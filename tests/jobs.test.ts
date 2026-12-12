import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { Store } from "../src/bun/backend/store";
import { Templates } from "../src/bun/backend/templates";
import { Jobs, textTags } from "../src/bun/backend/jobs";
import { optionsSchema, type Clip } from "../src/shared/model";
import fixtures from "./fixtures/job-tags.json";
test("tags match frozen reference", () => {
	for (const fixture of fixtures)
		expect(textTags(fixture.input)).toEqual(fixture.expected);
});
test("autosave preserves render and duplicate is transactional", () => {
	const root = mkdtempSync("/private/tmp/cutsy-b2-");
	const store = new Store(root);
	try {
		const jobs = new Jobs(store, new Templates(store));
		const parent = store.createJob(
			"/missing.mp4",
			"file",
			optionsSchema.parse({}),
			"Fixture",
		);
		store.patchJob(parent.id, { state: "succeeded", checkpoint: { duration: 100 } });
		const clip: Clip = {
			id: "clip",
			jobId: parent.id,
			start: 10,
			end: 25,
			hook: "Hi",
			title: "Original",
			description: "",
			hashtags: [],
			highlight_words: [],
			score: 1,
			category: "other",
			reason: "",
			words: [],
			style: parent.options.style,
			state: "succeeded",
			error: null,
			revision: 1,
			renderedRevision: 1,
			file: "/old.mp4",
		};
		store.saveClip(clip);
		const saved = jobs.handle({
			type: "text",
			id: "clip",
			changes: {
				title: "New",
				hashtags: "#hello HELLO",
				draft: { start: 12, end: "bad", hook: "draft" },
			},
		}).clip!;
		expect(saved.revision).toBe(1);
		expect(saved.file).toBe("/old.mp4");
		expect(saved.draft).toEqual({ start: 12, hook: "draft" });
		expect(() =>
			jobs.handle({ type: "duplicate", id: "clip", changes: { start: 10, end: 11 } }),
		).toThrow();
		expect(store.clips().length).toBe(1);
		const copy = jobs.handle({
			type: "duplicate",
			id: "clip",
			changes: { start: 12, end: 20 },
		}).clip!;
		expect(copy.id).not.toBe("clip");
		expect(copy.file).toBeNull();
		expect(copy.draft).toBeUndefined();
		expect(store.clip("clip")!.start).toBe(10);
		expect(store.jobs().filter((j) => j.kind === "render")).toHaveLength(1);
		expect(() => jobs.handle({ type: "render", id: copy.id, changes: {} })).toThrow(
			"current work",
		);
	} finally {
		store.db.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { finishWords } from "../src/bun/backend/speech";
import speechFixtures from "./fixtures/speech-final.json";
import { YoutubeRoutes } from "../src/bun/backend/media/routes";
test("final speech words match reference", () => {
	for (const fixture of speechFixtures)
		expect(finishWords(fixture.input)).toEqual(fixture.expected);
});
test("YouTube refusal tries apps and remembers the route", async () => {
	const routes = new YoutubeRoutes(
		[],
		() => 1000,
		async () => {},
	);
	const args: string[][] = [];
	const work = async (extra: string[]) => {
		args.push(extra);
		if (!extra.length) throw new Error("confirm you are not a bot");
		return "ok";
	};
	expect(await routes.run("https://youtube.com/watch?v=x", work)).toBe("ok");
	expect(args).toHaveLength(2);
	args.length = 0;
	await routes.run("https://youtube.com/watch?v=x", work);
	expect(args).toHaveLength(1);
	expect(args[0]).toContain("--extractor-args");
});
test("YouTube cooldown and cancellation never loop", async () => {
	let now = 1000;
	const routes = new YoutubeRoutes(
		[],
		() => now,
		async () => {},
	);
	let calls = 0;
	const work = async () => {
		calls++;
		throw new Error("HTTP Error 403");
	};
	await expect(routes.run("https://youtu.be/x", work)).rejects.toThrow("refusing");
	expect(calls).toBe(4);
	expect(routes.paused()).toBe(true);
	await expect(routes.run("https://youtu.be/x", work)).rejects.toThrow("refusing");
	expect(calls).toBe(4);
	now += 600001;
	expect(routes.paused()).toBe(false);
	const controller = new AbortController();
	controller.abort();
	await expect(
		routes.run("https://youtu.be/x", work, controller.signal),
	).rejects.toThrow();
	expect(calls).toBe(4);
});
import { JobSources } from "../src/bun/backend/job-sources";
import { Tools } from "../src/bun/backend/tools";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
test("source cleanup is opt-in, retains every clip before deletion and preserves external imports", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-b2-source-");
	const store = new Store(root);
	const before = process.env.CUTSY_TIDY;
	const tools = { path: (id: string) => Bun.which(id)! } as Tools;
	try {
		const job = store.createJob(
			"/external.mp4",
			"file",
			optionsSchema.parse({}),
			"Source",
		);
		const folder = `${root}/jobs/${job.id}`;
		mkdirSync(folder, { recursive: true });
		const source = `${folder}/source.mp4`;
		const proc = Bun.spawn([
			Bun.which("ffmpeg")!,
			"-v",
			"error",
			"-y",
			"-f",
			"lavfi",
			"-i",
			"testsrc2=s=160x90:r=10:d=5",
			"-f",
			"lavfi",
			"-i",
			"sine=frequency=440:duration=5",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			"-c:a",
			"aac",
			source,
		]);
		expect(await proc.exited).toBe(0);
		store.patchJob(job.id, { state: "succeeded", checkpoint: { source, duration: 5 } });
		store.saveClip({
			id: "keep",
			jobId: job.id,
			start: 1,
			end: 4,
			hook: "",
			title: "",
			description: "",
			hashtags: [],
			highlight_words: [],
			score: 1,
			category: "other",
			reason: "",
			words: [],
			style: job.options.style,
			state: "succeeded",
			error: null,
			revision: 1,
			renderedRevision: 1,
			file: "/render.mp4",
		});
		const sources = new JobSources(store, tools);
		delete process.env.CUTSY_TIDY;
		expect(await sources.slim(store.job(job.id)!, AbortSignal.timeout(10000))).toBe(0);
		expect(existsSync(source)).toBe(true);
		process.env.CUTSY_TIDY = "1";
		expect(
			await sources.slim(store.job(job.id)!, AbortSignal.timeout(10000)),
		).toBeGreaterThan(0);
		expect(existsSync(source)).toBe(false);
		const kept = store.clip("keep")!.retainedSource!;
		expect(existsSync(kept.path)).toBe(true);
		expect(kept.start).toBe(0);
		expect(kept.end).toBeGreaterThanOrEqual(4);
		const resolved = await sources.resolve(
			store.job(job.id)!,
			store.clip("keep")!,
			AbortSignal.timeout(10000),
		);
		expect(resolved.source).toBe(kept.path);
		const external = `${root}/external.mp4`;
		writeFileSync(external, "keep");
		store.patchJob(job.id, { checkpoint: { source: external, duration: 5 } });
		expect(sources.files(store.job(job.id)!)).not.toContain(external);
		expect(existsSync(external)).toBe(true);
	} finally {
		if (before === undefined) delete process.env.CUTSY_TIDY;
		else process.env.CUTSY_TIDY = before;
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { Pipeline } from "../src/bun/backend/pipeline";
import type { AIClient } from "../src/bun/backend/ai";
test("progressive blocks render before all transcription and restart reuses finished work", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-progress-");
	const store = new Store(root);
	const path = `${root}/source.mp4`;
	writeFileSync(path, "fixture");
	let transcribes = 0,
		renders = 0;
	const events: string[] = [];
	const ai = {
		canHear: async () => false,
		generate: async (_prompt: string, schema: { parse: (v: unknown) => unknown }) =>
			schema.parse([{ start: 0, end: 20, score: 80, title: "Moment", hook: "Moment" }]),
	} as unknown as AIClient;
	const pipeline = new Pipeline(store, new Tools(store, []), ai);
	pipeline.media.probe = async () => ({ duration: 1800, width: 640, height: 360 });
	pipeline.media.thumbnail = async () => {};
	pipeline.media.loudness = async () => Array(600).fill(-20);
	pipeline.speech.transcribe = async (
		_source,
		_folder,
		_duration,
		_language,
		_signal,
		_onChunk,
		existing = [],
		_resume = 0,
		start = 0,
	) => {
		transcribes++;
		events.push("transcribe");
		await Promise.resolve();
		return [
			...existing,
			...Array.from({ length: 40 }, (_, i) => ({
				w: i % 5 === 4 ? "end." : "word",
				s: start + i,
				e: start + i + 0.8,
			})),
		];
	};
	pipeline.renderer.render = async (_source, clip, folder) => {
		renders++;
		events.push("render");
		const file = `${folder}/${clip.id}.mp4`;
		writeFileSync(file, "done");
		return file;
	};
	const job = store.createJob(
		path,
		"file",
		optionsSchema.parse({ captions: false, maxClips: 3 }),
		"Fixture",
	);
	try {
		await pipeline.execute(job, new AbortController().signal);
		expect(transcribes).toBe(3);
		expect(renders).toBe(3);
		expect(events.indexOf("render")).toBeLessThan(events.lastIndexOf("transcribe"));
		expect(store.job(job.id)!.checkpoint.doneBlocks).toBe(3);
		await pipeline.execute(store.job(job.id)!, new AbortController().signal);
		expect(transcribes).toBe(3);
		expect(renders).toBe(3);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { canAdmit } from "../src/bun/backend/load";
test("adaptive admission starts one, then spaces additional jobs and respects pressure", () => {
	expect(canAdmit(0, 100, true, 100, 2)).toBe(true);
	expect(canAdmit(1, 100, false, 6000, 2)).toBe(false);
	expect(canAdmit(1, 100, false, 6101, 2)).toBe(true);
	expect(canAdmit(1, 100, true, 10000, 2)).toBe(false);
	expect(canAdmit(2, 100, false, 10000, 2)).toBe(false);
});
test("independent lanes cannot own the same clip or overwrite the same revision concurrently", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-lanes-");
	const first = new Store(root),
		second = new Store(root);
	const source = `${root}/source.mp4`;
	writeFileSync(source, "fixture");
	try {
		const parent = first.createJob(source, "file", optionsSchema.parse({}), "Parent");
		first.patchJob(parent.id, {
			state: "succeeded",
			checkpoint: { source, duration: 30 },
		});
		first.saveClip({
			id: "shared",
			jobId: parent.id,
			start: 0,
			end: 10,
			hook: "",
			title: "",
			description: "",
			hashtags: [],
			highlight_words: [],
			score: 1,
			category: "other",
			reason: "",
			words: [],
			style: parent.options.style,
			state: "queued",
			error: null,
			revision: 1,
			renderedRevision: 0,
			file: null,
		});
		const jobs = [first, second].map((store) => {
			const job = store.createJob(source, "render", parent.options, "Render");
			store.patchJob(job.id, { checkpoint: { clipId: "shared" } });
			return store.job(job.id)!;
		});
		let writing = 0,
			maximum = 0,
			renders = 0;
		const pipelines = [first, second].map((store) => {
			const pipeline = new Pipeline(store, new Tools(store, []));
			pipeline.renderer.render = async (_source, clip, folder) => {
				writing++;
				renders++;
				maximum = Math.max(maximum, writing);
				await new Promise((resolve) => setTimeout(resolve, 20));
				const file = `${folder}/${clip.id}.mp4`;
				writeFileSync(file, "done");
				writing--;
				return file;
			};
			return pipeline;
		});
		await Promise.all(
			pipelines.map((pipeline, index) =>
				pipeline.execute(jobs[index]!, AbortSignal.timeout(5000)),
			),
		);
		expect(maximum).toBe(1);
		expect(renders).toBe(1);
		expect(first.clipInUse("shared")).toBe(false);
	} finally {
		first.close();
		second.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { deleteJobFiles } from "../src/bun/backend/job-delete";
import { symlinkSync } from "node:fs";
test("job deletion refuses symlinks and in-use assets and removes only the owned directory", () => {
	const root = mkdtempSync("/private/tmp/cutsy-delete-");
	const store = new Store(root);
	try {
		const job = store.createJob("/outside", "file", optionsSchema.parse({}), "Delete");
		store.patchJob(job.id, { state: "succeeded" });
		const folder = `${root}/jobs/${job.id}`;
		mkdirSync(folder);
		writeFileSync(`${folder}/source.mp4`, "owned");
		writeFileSync(`${root}/keep`, "outside");
		symlinkSync(`${root}/keep`, `${folder}/link`);
		expect(() => deleteJobFiles(store, job.id)).toThrow("symbolic");
		expect(existsSync(`${root}/keep`)).toBe(true);
		rmSync(`${folder}/link`);
		expect(() => deleteJobFiles(store, "../../outside")).toThrow();
		store.saveClip({ id: "in-use", jobId: job.id, state: "succeeded" } as Clip);
		store.acquireClip("in-use", "test", Date.now() + 10000);
		expect(() => deleteJobFiles(store, job.id)).toThrow("in use");
		store.releaseClip("in-use", "test");
		deleteJobFiles(store, job.id);
		expect(existsSync(folder)).toBe(false);
		expect(existsSync(`${root}/keep`)).toBe(true);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
test("late render completion cannot resurrect a cancelled dropped clip", () => {
	const root = mkdtempSync("/private/tmp/cutsy-cancel-");
	const store = new Store(root);
	try {
		const job = store.createJob("/source", "file", optionsSchema.parse({}), "Cancel");
		const clip: Clip = {
			id: "cancelled",
			jobId: job.id,
			start: 0,
			end: 10,
			hook: "",
			title: "",
			description: "",
			hashtags: [],
			highlight_words: [],
			score: 0,
			category: "other",
			reason: "",
			words: [],
			style: job.options.style,
			state: "running",
			error: null,
			revision: 1,
			renderedRevision: 0,
			file: null,
		};
		store.saveClip(clip);
		store.patchJob(job.id, { state: "cancelled" });
		store.saveClip({ ...clip, state: "succeeded", file: "/late.mp4" });
		expect(store.clip(clip.id)!.state).toBe("dropped");
		store.patchJob(job.id, { state: "queued" });
		store.saveClip({ ...clip, state: "queued" }, true);
		expect(store.clip(clip.id)!.state).toBe("queued");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { shows, speechLanguage } from "../src/bun/backend/pipeline/clip-policy";
test("caption and heading visibility and detected installed speech language follow the clip look", () => {
	const options = optionsSchema.parse({});
	const clip = { style: options.style } as Clip;
	expect(shows(clip)).toEqual({ captions: true, heading: true });
	const tools = {
		path: (id: string) => {
			if (id === "speech-ar") return "/model";
			throw new Error("missing");
		},
	} as Tools;
	const job = { options, checkpoint: { spokenLanguage: "ar-SA" } } as never;
	expect(speechLanguage(job, tools)).toBe("ar");
});
test("unchanged remake reuses corrected captions without a second provider call", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-remake-");
	const store = new Store(root);
	const source = `${root}/source.mp4`;
	writeFileSync(source, "fixture");
	let calls = 0;
	const ai = {
		canHear: async () => false,
		generate: async (
			_prompt: string,
			schema: { parse: (value: unknown) => unknown },
			purpose: string,
		) => {
			calls++;
			if (purpose === "Video: finding clips")
				return schema.parse([
					{ start: 0, end: 20, score: 80, title: "Moment", hook: "Moment" },
				]);
			throw new Error("mock unavailable");
		},
	} as unknown as AIClient;
	const pipeline = new Pipeline(store, new Tools(store, []), ai);
	pipeline.media.probe = async () => ({ duration: 30, width: 640, height: 360 });
	pipeline.media.thumbnail = async () => {};
	pipeline.media.loudness = async () => Array(30).fill(-20);
	pipeline.speech.transcribe = async () =>
		Array.from({ length: 30 }, (_, i) => ({
			w: i % 5 === 4 ? "end." : "word",
			s: i,
			e: i + 0.8,
		}));
	pipeline.renderer.render = async (_source, clip, folder) => {
		const file = `${folder}/${clip.id}.mp4`;
		writeFileSync(file, "done");
		return file;
	};
	const job = store.createJob(
		source,
		"file",
		optionsSchema.parse({ maxClips: 1 }),
		"Fixture",
	);
	try {
		await pipeline.execute(job, AbortSignal.timeout(5000));
		const clip = store.clips(job.id)[0]!;
		expect(clip.captionCache).toBeDefined();
		const before = calls;
		store.saveClip({ ...clip, revision: 2, state: "queued" });
		const remake = store.createJob(source, "render", job.options, "Remake");
		store.patchJob(remake.id, { checkpoint: { clipId: clip.id } });
		await pipeline.execute(store.job(remake.id)!, AbortSignal.timeout(5000));
		expect(calls).toBe(before);
		expect(store.clip(clip.id)!.renderedRevision).toBe(2);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { findOffset } from "../src/bun/backend/media/offset";
import offsetFixtures from "./fixtures/audio-offset.json";
test("FFT audio correlation matches frozen reference offsets and short or silent fallback", () => {
	let seed = 42;
	const full = Int16Array.from({ length: 80000 }, () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return (seed >>> 16) - 32768;
	});
	for (const fixture of offsetFixtures)
		expect(
			findOffset(
				full,
				full.slice(fixture.start, fixture.start + fixture.length),
				fixture.expectedTime,
			),
		).toBe(fixture.result);
	expect(findOffset(full, new Int16Array(20000), 1.5)).toBe(1.5);
});
import { publicAddress, remoteBytes } from "../src/bun/backend/media/remote";
import { biggest, Media } from "../src/bun/backend/media";
test("artwork requests reject private addresses and non-HTTPS URLs", async () => {
	for (const address of [
		"127.0.0.1",
		"10.0.0.2",
		"169.254.169.254",
		"172.16.0.1",
		"192.168.1.2",
		"::1",
		"::ffff:127.0.0.1",
		"fd00::1",
		"2001:db8::1",
	])
		expect(publicAddress(address)).toBe(false);
	expect(publicAddress("8.8.8.8")).toBe(true);
	expect(publicAddress("2606:4700:4700::1111")).toBe(true);
	await expect(
		remoteBytes("http://example.com", 100, AbortSignal.timeout(1000)),
	).rejects.toThrow("HTTPS");
});
test("preview ladder caches oEmbed and honors shallow YouTube lookups", async () => {
	const media = new Media({} as Tools);
	let oembeds = 0,
		metadata = 0;
	media.oembed = async () => {
		oembeds++;
		return {
			title: "Video",
			uploader: "Channel",
			duration: 0,
			live: false,
			thumbnail: "",
			url: "https://youtu.be/x",
		};
	};
	media.metadata = async () => {
		metadata++;
		throw new Error("unexpected player request");
	};
	expect((await media.preview("https://youtu.be/x")).title).toBe("Video");
	await media.preview("https://youtu.be/x");
	expect(oembeds).toBe(1);
	expect(metadata).toBe(0);
	media.oembed = async () => null;
	await expect(
		media.preview("https://youtu.be/y", AbortSignal.timeout(1000), false),
	).rejects.toThrow("public");
	expect(metadata).toBe(0);
});
test("completed download selection uses the largest result and ignores partial files", () => {
	const folder = mkdtempSync("/private/tmp/cutsy-biggest-");
	try {
		writeFileSync(`${folder}/source.mp4`, "small");
		writeFileSync(`${folder}/source.webm`, "a larger video");
		writeFileSync(`${folder}/source.mp4.part`, "x".repeat(100));
		expect(biggest(folder, "source")).toBe(`${folder}/source.webm`);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
import { publicJob, publicClip } from "../src/bun/backend/job-public";
test("public jobs and clips strip private paths and caches, queue epoch changes only with state", () => {
	const root = mkdtempSync("/private/tmp/cutsy-public-");
	const store = new Store(root);
	try {
		const job = store.createJob(
			"/secret/input.mp4",
			"file",
			optionsSchema.parse({}),
			"Public",
		);
		const epoch = store.queueEpoch();
		store.patchJob(job.id, { progress: 25 });
		expect(store.queueEpoch()).toBe(epoch);
		store.patchJob(job.id, { state: "running" });
		expect(store.queueEpoch()).toBe(epoch + 1);
		const projected = publicJob(
			{
				...job,
				checkpoint: {
					source: "/secret/path",
					audio: "/private/audio",
					duration: 30,
					token: "secret",
				},
			},
			2,
		);
		expect(projected.source).toBe("");
		expect(projected.checkpoint).toEqual({ duration: 30 });
		expect(projected.stage).toContain("2 videos ahead");
		const clip = {
			id: "clip",
			file: "/private/render.mp4",
			heard: { words: [] },
			retainedSource: { path: "/private/source" },
			captionCache: { words: [] },
			translationCache: { words: [] },
		} as unknown as Clip;
		const output = publicClip(clip);
		expect(output.file).toBe("clip");
		expect(output.heard).toBeUndefined();
		expect(output.retainedSource).toBeUndefined();
		expect(JSON.stringify(output)).not.toContain("/private");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
test("section retry schedule is 0, 20 and 60 seconds and abort stops later attempts", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-retries-");
	const store = new Store(root);
	const waits: number[] = [];
	try {
		const sources = new JobSources(
			store,
			{} as Tools,
			undefined,
			async (milliseconds, signal) => {
				signal.throwIfAborted();
				waits.push(milliseconds);
			},
		);
		let attempts = 0;
		sources.resolve = async () => {
			attempts++;
			if (attempts < 3) throw new Error("refused");
			return { source: "/section.mp4", offset: 0 };
		};
		expect(
			await sources.fetch({} as never, {} as Clip, AbortSignal.timeout(1000)),
		).toEqual({ source: "/section.mp4", offset: 0 });
		expect(waits).toEqual([20000, 60000]);
		expect(attempts).toBe(3);
		const controller = new AbortController();
		sources.resolve = async () => {
			controller.abort();
			throw new Error("cancel");
		};
		await expect(
			sources.fetch({} as never, {} as Clip, controller.signal),
		).rejects.toThrow();
		expect(waits).toHaveLength(2);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
test("audio-first URL work falls back from two whole-download failures to a section", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-url-fallback-");
	const store = new Store(root),
		source = `${root}/source.mp4`;
	const tools = {
		path: (id: string) => {
			const path = Bun.which(id);
			if (!path) throw new Error("missing");
			return path;
		},
	} as Tools;
	let whole = 0,
		sections = 0;
	const order: string[] = [];
	const ai = {
		canHear: async () => false,
		generate: async (_prompt: string, schema: { parse: (v: unknown) => unknown }) =>
			schema.parse([{ start: 0, end: 10, score: 80, title: "Moment", hook: "Moment" }]),
	} as unknown as AIClient;
	const pipeline = new Pipeline(store, tools, ai);
	try {
		const make = Bun.spawn([
			Bun.which("ffmpeg")!,
			"-v",
			"error",
			"-y",
			"-f",
			"lavfi",
			"-i",
			"testsrc2=s=160x90:r=10:d=12",
			"-f",
			"lavfi",
			"-i",
			"anoisesrc=d=12:seed=42",
			"-c:v",
			"libx264",
			"-c:a",
			"aac",
			source,
		]);
		expect(await make.exited).toBe(0);
		pipeline.media.metadata = async () => ({
			title: "Fixture",
			uploader: "",
			duration: 12,
			live: false,
			url: "",
			thumbnail: "",
		});
		pipeline.media.saveThumb = async () => false;
		pipeline.media.downloadAudio = async () => {
			order.push("audio");
			return source;
		};
		pipeline.media.download = async () => {
			whole++;
			order.push("whole");
			throw new Error("refused");
		};
		pipeline.media.downloadSection = async () => {
			sections++;
			return source;
		};
		pipeline.media.loudness = async () => Array(12).fill(-20);
		pipeline.speech.transcribe = async () => {
			order.push("transcribe");
			return Array.from({ length: 12 }, (_, i) => ({
				w: i % 4 === 3 ? "end." : "word",
				s: i,
				e: i + 0.8,
			}));
		};
		pipeline.renderer.render = async (_source, clip, folder) => {
			const file = `${folder}/${clip.id}.mp4`;
			writeFileSync(file, "done");
			return file;
		};
		const job = store.createJob(
			"https://youtu.be/fixture",
			"url",
			optionsSchema.parse({ captions: false, maxClips: 1, minLength: 5, maxLength: 15 }),
			"Fixture",
		);
		await pipeline.execute(job, AbortSignal.timeout(10000));
		expect(order[0]).toBe("audio");
		expect(whole).toBe(2);
		expect(sections).toBe(1);
		expect(store.clips(job.id)[0]!.state).toBe("succeeded");
		expect(store.job(job.id)!.checkpoint.metadataReady).toBe(true);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { abortable } from "../src/bun/backend/pipeline/wait";
test("per-clip timeout aborts encoding, marks failure and releases its lease", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-timeout-");
	const store = new Store(root),
		source = `${root}/source.mp4`;
	writeFileSync(source, "fixture");
	try {
		const parent = store.createJob(
			source,
			"file",
			optionsSchema.parse({ captions: false }),
			"Source",
		);
		store.patchJob(parent.id, {
			state: "succeeded",
			checkpoint: { source, duration: 30 },
		});
		store.saveClip({
			id: "timeout",
			jobId: parent.id,
			start: 0,
			end: 10,
			hook: "",
			title: "",
			description: "",
			hashtags: [],
			highlight_words: [],
			score: 0,
			category: "other",
			reason: "",
			words: [],
			style: { ...parent.options.style, captions: false },
			state: "queued",
			error: null,
			revision: 2,
			renderedRevision: 1,
			file: null,
		});
		const job = store.createJob(source, "render", parent.options, "Timeout");
		store.patchJob(job.id, { checkpoint: { clipId: "timeout" } });
		const pipeline = new Pipeline(store, new Tools(store, []));
		pipeline.clipTimeoutMs = 10;
		pipeline.renderer.render = async (_source, _clip, _folder, signal) =>
			abortable(new Promise<string>(() => {}), signal);
		await expect(
			pipeline.execute(store.job(job.id)!, AbortSignal.timeout(1000)),
		).rejects.toThrow();
		expect(store.clip("timeout")!.state).toBe("failed");
		expect(store.clipInUse("timeout")).toBe(false);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
test("job options inherit creator and ready campaign rules while explicit empty text clears defaults", () => {
	const root = mkdtempSync("/private/tmp/cutsy-inherit-");
	const store = new Store(root);
	try {
		store.saveEntity({
			id: "creator",
			kind: "creator",
			name: "Creator",
			updatedAt: 0,
			data: { max_clips: 3, hook_text: "Creator hook", campaign_use: "campaign" },
		});
		store.saveEntity({
			id: "campaign",
			kind: "campaign",
			name: "Campaign",
			updatedAt: 0,
			data: { ready: true, rules: { max_clips: 4, min_len: 10, max_len: 30 } },
		});
		const jobs = new Jobs(store, new Templates(store));
		const options = jobs.options({ creatorId: "creator", hookText: "" });
		expect(options.maxClips).toBe(4);
		expect(options.minLength).toBe(10);
		expect(options.campaignId).toBe("campaign");
		const unbranded = jobs.options({ creatorId: "creator", campaignId: null });
		expect(unbranded.campaignId).toBeNull();
		expect(unbranded.maxClips).toBe(3);
		expect(options.hookText).toBe("");
		expect(jobs.options({ creatorId: "creator", maxClips: 2 }).maxClips).toBe(2);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
import { SourceCamera } from "../src/bun/backend/source-camera";
test("camera detection caches absence and coalesces concurrent clips, then persists a creator camera", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-source-camera-");
	const store = new Store(root);
	let calls = 0;
	try {
		const job = store.createJob("/source", "file", optionsSchema.parse({}), "Camera");
		const missing = new SourceCamera(store, async () => {
			calls++;
			await Promise.resolve();
			return null;
		});
		await Promise.all([
			missing.get(job.id, "/source", AbortSignal.timeout(1000)),
			missing.get(job.id, "/piece", AbortSignal.timeout(1000)),
		]);
		await missing.get(job.id, "/another", AbortSignal.timeout(1000));
		expect(calls).toBe(1);
		store.saveEntity({
			id: "camera-owner",
			kind: "creator",
			name: "Owner",
			data: {},
			updatedAt: 0,
		});
		const owned = store.createJob(
			"/source",
			"file",
			optionsSchema.parse({ creatorId: "camera-owner" }),
			"Camera",
		);
		const camera = { x: 0.1, y: 0.2, w: 0.2, h: 0.3 };
		const finder = new SourceCamera(store, async () => camera);
		expect(await finder.get(owned.id, "/source", AbortSignal.timeout(1000))).toEqual(
			camera,
		);
		expect(store.entity("camera-owner")!.data.cam).toEqual(camera);
		expect(store.job(owned.id)!.checkpoint.camSrc).toEqual(camera);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("source checkpoints preserve concurrent edits and reject stale or deleted clips", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-source-edits-");
	const worker = new Store(root),
		editor = new Store(root);
	const tidy = process.env.CUTSY_TIDY;
	try {
		const jobs = new Jobs(editor, new Templates(editor));
		const sources = new JobSources(worker, new Tools(worker, []));
		const parent = worker.createJob(
			"https://youtu.be/fixture",
			"url",
			optionsSchema.parse({}),
			"Source",
		);
		const { pickSchema } = await import("../src/shared/model");
		const clip: Clip = {
			...pickSchema.parse({
				start: 5,
				end: 15,
				score: 80,
				title: "Original",
				hook: "Hook",
			}),
			id: "source-test",
			jobId: parent.id,
			words: [],
			style: parent.options.style,
			state: "queued",
			error: null,
			revision: 1,
			renderedRevision: 0,
			file: null,
		};
		worker.saveClip(clip);
		const section = root + "/section.mp4";
		writeFileSync(section, "fixture");
		let resume!: (path: string) => void;
		sources.media.downloadSection = () =>
			new Promise<string>((resolve) => {
				resume = resolve;
			});
		sources.media.probe = async () => ({ width: 1280, height: 720, duration: 30 });
		const signal = AbortSignal.timeout(5000);
		const work = sources.resolve(parent, structuredClone(clip), signal);
		const changes = {
			title: "Edited",
			description: "Caption",
			hashtags: ["news"],
			draft: { hook: "Draft" },
		};
		jobs.handle({ type: "text", id: clip.id, changes });
		expect(editor.clip(clip.id)).toMatchObject(changes);
		resume(section);
		await work;
		expect(editor.clip(clip.id)).toMatchObject({
			...changes,
			retainedSource: { path: section },
		});
		process.env.CUTSY_TIDY = "1";
		sources.media.probe = async () => {
			jobs.handle({
				type: "text",
				id: clip.id,
				changes: { description: "Saved during shrink" },
			});
			return { width: 1280, height: 720, duration: 30 };
		};
		await sources.shrinkStretches(
			{ ...parent, state: "succeeded", createdAt: 0 },
			signal,
		);
		expect(editor.clip(clip.id)).toMatchObject({
			...changes,
			description: "Saved during shrink",
			retainedSource: { shrunk: true },
		});
		sources.media.probe = async () => ({ width: 1280, height: 720, duration: 30 });
		worker.saveClip(clip);
		const stale = sources.resolve(parent, structuredClone(clip), signal);
		editor.saveClip({ ...clip, revision: 2, title: "Newer" });
		resume(section);
		await expect(stale).rejects.toThrow("Clip changed");
		expect(worker.clip(clip.id)?.title).toBe("Newer");
		const removed = sources.resolve(parent, editor.clip(clip.id)!, signal);
		editor.db.query("DELETE FROM clips WHERE id=?").run(clip.id);
		resume(section);
		await expect(removed).rejects.toThrow("Clip changed");
		expect(worker.clip(clip.id)).toBeUndefined();
	} finally {
		if (tidy === undefined) delete process.env.CUTSY_TIDY;
		else process.env.CUTSY_TIDY = tidy;
		worker.close();
		editor.close();
		rmSync(root, { recursive: true, force: true });
	}
});
