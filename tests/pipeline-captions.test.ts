import { test, expect } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Tools } from "../src/bun/backend/tools";
import { Pipeline } from "../src/bun/backend/pipeline";
import { optionsSchema } from "../src/shared/model";
import type { AIClient } from "../src/bun/backend/ai";

test("caption-off pipeline makes only the picking call and keeps the heading", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-caption-flow-"));
	const store = new Store(root);
	const source = join(root, "source.mp4");
	writeFileSync(source, "fixture");
	const purposes: string[] = [];
	const ai = {
		async canHear() {
			return false;
		},
		async generate(
			_prompt: string,
			schema: { parse: (value: unknown) => unknown },
			purpose: string,
		) {
			purposes.push(purpose);
			return schema.parse([
				{ start: 0, end: 20, score: 80, title: "Fixture", hook: "A fixture heading" },
			]);
		},
	} as unknown as AIClient;
	const pipeline = new Pipeline(store, new Tools(store, []), ai);
	pipeline.media.probe = async () => ({ duration: 30, width: 640, height: 360 });
	pipeline.media.thumbnail = async () => {};
	pipeline.media.loudness = async () => Array(30).fill(-20);
	pipeline.speech.transcribe = async () =>
		Array.from({ length: 30 }, (_, i) => ({
			w: i % 5 === 4 ? "ends." : "word",
			s: i,
			e: i + 0.8,
		}));
	pipeline.renderer.render = async (_source, clip, folder) => {
		const file = join(folder, clip.id + ".mp4");
		writeFileSync(file, "fixture output");
		return file;
	};
	const job = store.createJob(
		source,
		"file",
		optionsSchema.parse({ captions: false, maxClips: 1 }),
		"Fixture",
	);
	try {
		await pipeline.execute(job, new AbortController().signal);
		expect(purposes).toEqual(["Video: finding clips"]);
		expect(store.clips(job.id)[0]?.style.captions).toBe(false);
		expect(store.clips(job.id)[0]?.hook).toBe("A fixture heading");
		expect(store.job(job.id)?.state).toBe("succeeded");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("a decided clip with no speech is dropped instead of rendered or announced ready", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-silent-clip-"));
	const store = new Store(root);
	const source = join(root, "source.mp4");
	writeFileSync(source, "fixture");
	let renders = 0;
	const ai = {
		async canHear() {
			return true;
		},
		async generate(
			_prompt: string,
			schema: { parse: (value: unknown) => unknown },
			purpose: string,
		) {
			if (purpose === "Video: finding clips")
				return schema.parse([
					{ start: 0, end: 20, score: 80, title: "Fixture", hook: "A fixture heading" },
				]);
			return schema.parse({
				start: 0,
				end: 20,
				payoff: "Nobody talks",
				payoff_end: 20,
				phrases: [],
			});
		},
	} as unknown as AIClient;
	const pipeline = new Pipeline(store, new Tools(store, []), ai);
	pipeline.media.probe = async () => ({ duration: 30, width: 640, height: 360 });
	pipeline.media.thumbnail = async () => {};
	pipeline.media.loudness = async () => Array(30).fill(-20);
	pipeline.media.clipSound = async () => ({
		audio: { data: "fixture", mime: "audio/wav" },
		pcm: new Int16Array(16000),
		wav: source,
	});
	pipeline.speech.transcribe = async () =>
		Array.from({ length: 30 }, (_, i) => ({
			w: i % 5 === 4 ? "ends." : "word",
			s: i,
			e: i + 0.8,
		}));
	pipeline.renderer.render = async () => {
		renders++;
		throw new Error("A silent clip must not render");
	};
	const job = store.createJob(
		source,
		"file",
		optionsSchema.parse({ maxClips: 1 }),
		"Fixture",
	);
	try {
		await pipeline.execute(job, new AbortController().signal);
		expect(store.clips(job.id)[0]?.state).toBe("dropped");
		expect(store.job(job.id)?.stage).toBe("No strong moments found");
		expect(renders).toBe(0);
		expect(store.events().some((event) => event.title === "Your clips are ready")).toBe(
			false,
		);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("borrowed YouTube speech and the cached English fallback avoid unrelated ASR", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-youtube-flow-"));
	const store = new Store(root),
		source = join(root, "source.mp4");
	writeFileSync(source, "fixture");
	let speech = 0,
		spokenFetches = 0,
		englishFetches = 0;
	const ai = {
		async canHear() {
			return false;
		},
		async generate(
			prompt: string,
			schema: { parse: (value: unknown) => unknown },
			purpose: string,
		) {
			const slots = [...prompt.matchAll(/^\d+: (.*)$/gm)].map((match) => match[1]);
			return schema.parse(
				purpose === "Video: finding clips"
					? [
							{ start: 0, end: 7, score: 80, title: "First", hook: "First moment" },
							{ start: 20, end: 27, score: 70, title: "Second", hook: "Second moment" },
						]
					: slots,
			);
		},
	} as unknown as AIClient;
	const pipeline = new Pipeline(store, new Tools(store, []), ai);
	pipeline.media.saveThumb = async () => false;
	pipeline.media.metadata = async () => ({
		title: "Fixture",
		uploader: "Fixture channel",
		duration: 30,
		live: false,
		url: "",
		thumbnail: "",
	});
	pipeline.media.download = async () => source;
	pipeline.media.downloadAudio = async () => source;
	pipeline.media.probe = async () => ({ duration: 30, width: 640, height: 360 });
	pipeline.media.thumbnail = async () => {};
	pipeline.media.loudness = async () => Array(30).fill(-20);
	pipeline.media.youtubeWords = async (_url, _signal, english) => {
		if (english) englishFetches++;
		else spokenFetches++;
		return {
			language: english ? "en" : "ar",
			words: Array.from({ length: 30 }, (_, i) => ({
				w: english ? (i % 5 === 4 ? "ends." : "word") : i % 5 === 4 ? "مرحبا." : "مرحبا",
				s: i,
				e: i + 0.8,
			})),
		};
	};
	pipeline.speech.transcribe = async () => {
		speech++;
		throw new Error("Arabic model unavailable");
	};
	pipeline.renderer.render = async (_source, clip, folder) => {
		const file = join(folder, clip.id + ".mp4");
		writeFileSync(file, "fixture output");
		return file;
	};
	const job = store.createJob(
		"https://youtube.com/watch?v=fixture",
		"url",
		optionsSchema.parse({ minLength: 5, maxLength: 10, maxClips: 2 }),
		"Fixture",
	);
	try {
		await pipeline.execute(job, new AbortController().signal);
		expect(store.job(job.id)?.checkpoint).toMatchObject({
			transcriptFrom: "youtube",
			spokenLanguage: "ar",
		});
		expect(store.clips(job.id)).toHaveLength(2);
		expect(speech).toBe(0);
		expect(spokenFetches).toBe(1);
		expect(englishFetches).toBe(1);
		expect(
			store
				.clips(job.id)
				.every((clip) => clip.words.every((word) => /[a-z]/i.test(word.w))),
		).toBe(true);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("remaking a corrected clip fills both extended edges and preserves the edit across trims", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-remake-"));
	const store = new Store(root);
	try {
		const { Jobs } = await import("../src/bun/backend/jobs");
		const { Templates } = await import("../src/bun/backend/templates");
		const { pickSchema } = await import("../src/shared/model");
		const jobs = new Jobs(store, new Templates(store));
		const source = join(root, "source.mp4");
		writeFileSync(source, "fixture");
		const parent = store.createJob(source, "file", optionsSchema.parse({}), "Parent");
		store.patchJob(parent.id, {
			state: "succeeded",
			checkpoint: { source, duration: 30 },
		});
		const original = { w: "heard", s: 5, e: 6 };
		const corrected = { w: "herd", s: 5.1, e: 6 };
		const before = { w: "the", s: 3.6, e: 4 };
		const after = { w: "moved", s: 10.1, e: 10.4 };
		store.set("internal.transcript." + parent.id, [before, original, after]);
		store.saveClip({
			...pickSchema.parse({ start: 4, end: 10, score: 80, title: "Test", hook: "Test" }),
			id: "clip",
			jobId: parent.id,
			words: [original],
			heard: { start: 4, end: 10, lang: "en", words: [original] },
			style: parent.options.style,
			state: "succeeded",
			error: null,
			revision: 1,
			renderedRevision: 1,
			file: null,
		});
		const pipeline = new Pipeline(store, new Tools(store, []), {
			generate: async () => [],
		} as unknown as AIClient);
		pipeline.renderer.render = async (_, clip, folder) => {
			const path = join(folder, clip.id + ".mp4");
			writeFileSync(path, "done");
			return path;
		};
		const remake = async (changes: import("../src/shared/jobs").RenderChanges) => {
			jobs.handle({ type: "render", id: "clip", changes });
			const job = store.jobs().find((j) => j.kind === "render" && j.state === "queued")!;
			await pipeline.execute(job, AbortSignal.timeout(5000));
			return store.clip("clip")!.words;
		};
		expect(await remake({ words: [corrected] })).toEqual([corrected]);
		expect(await remake({ start: 3.5, end: 10.5 })).toEqual([before, corrected, after]);
		expect(await remake({ start: 6, end: 10 })).toEqual([]);
		expect(await remake({ start: 4, end: 10 })).toEqual([corrected]);
		expect(await remake({ start: 7, end: 10.5 })).toEqual([after]);
		const second = { ...after, w: "ran" };
		expect(await remake({ words: [second] })).toEqual([second]);
		expect(await remake({ start: 3.5, end: 10.5 })).toEqual([before, corrected, second]);
		const crossing = { ...second, s: 8, e: 10 };
		await remake({ words: [before, corrected, crossing] });
		const shorter = await remake({ end: 9 });
		expect(shorter.at(-1)).toEqual(crossing);
		await remake({
			words: shorter.map((word, i) => (i === 0 ? { ...word, w: "a" } : word)),
		});
		expect((await remake({ end: 10.5 })).at(-1)).toEqual(crossing);
	} finally {
		store.close();
		rmSync(root, { force: true, recursive: true });
	}
});

test("a save from another connection during listening survives preparation and rendering", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-listen-save-"));
	const worker = new Store(root),
		editor = new Store(root);
	try {
		const { Jobs } = await import("../src/bun/backend/jobs");
		const { Templates } = await import("../src/bun/backend/templates");
		const jobs = new Jobs(editor, new Templates(editor));
		const source = join(root, "fixture.mp4");
		writeFileSync(source, "fixture");
		const parent = worker.createJob(
			source,
			"file",
			optionsSchema.parse({ maxClips: 1 }),
			"Source",
		);
		const changes = {
			title: "Saved title",
			description: "Saved caption",
			hashtags: ["updated"],
			draft: { hook: "Draft" },
		};
		const ai = {
			canHear: async () => true,
			async generate(_prompt: string, _schema: unknown, purpose: string) {
				if (purpose === "Video: finding clips")
					return [{ start: 0, end: 20, score: 80, title: "Original", hook: "Heading" }];
				if (purpose === "Clip: listening for captions") {
					const [queued] = editor.clips(parent.id);
					jobs.handle({ type: "text", id: queued!.id, changes });
					return {
						start: 0,
						end: 20,
						payoff: "Moment",
						payoff_end: 20,
						language: "en",
						phrases: [{ text: "We can hear you", start: 1, end: 5 }],
					};
				}
				return [];
			},
		} as unknown as AIClient;
		const pipeline = new Pipeline(worker, new Tools(worker, []), ai);
		pipeline.media.probe = async () => ({ duration: 30, width: 640, height: 360 });
		pipeline.media.thumbnail = async () => {};
		pipeline.media.loudness = async () => Array(30).fill(-20);
		pipeline.media.clipSound = async () => ({
			audio: { data: "fixture", mime: "audio/wav" },
			pcm: new Int16Array(16000),
			wav: source,
		});
		pipeline.speech.transcribe = async () =>
			Array.from({ length: 30 }, (_, s) => ({ w: "word", s, e: s + 0.8 }));
		pipeline.renderer.render = async () => source;
		await pipeline.execute(parent, AbortSignal.timeout(5000));
		const [clip] = editor.clips(parent.id);
		expect(clip?.heard).toBeDefined();
		expect(clip).toMatchObject({ ...changes, state: "succeeded" });
	} finally {
		editor.close();
		worker.close();
		rmSync(root, { recursive: true, force: true });
	}
});
