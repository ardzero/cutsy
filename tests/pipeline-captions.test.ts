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
