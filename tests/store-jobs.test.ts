import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rangeResponse } from "../src/bun/backend/assets";
import { ImportDrafts, importUrl } from "../src/bun/backend/imports";
import {
	Jobs,
	deleteJobFiles,
	friendly,
	publicClip,
	publicJob,
} from "../src/bun/backend/jobs";
import { AppService } from "../src/bun/backend/service";
import { Store } from "../src/bun/backend/store";
import { Templates } from "../src/bun/backend/templates";
import { Tools } from "../src/bun/backend/tools";
import { optionsSchema, type Clip } from "../src/shared/model";

const withStore = <T>(fn: (store: Store, root: string) => T): T => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-store-"));
	const store = new Store(root);
	try {
		return fn(store, root);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
};

test("Store claims jobs exclusively and persists cancellation without requeue", () =>
	withStore((store) => {
		const job = store.createJob(
			"https://www.youtube.com/watch?v=dQw4w9WgXcQ",
			"url",
			optionsSchema.parse({}),
			"Demo",
		);
		expect(store.claim()?.id).toBe(job.id);
		expect(store.claim()).toBeUndefined();

		store.patchJob(job.id, { state: "cancelled", stage: "Stopping" });
		store.recover();
		expect(store.job(job.id)?.state).toBe("cancelled");
	}));

test("Jobs text updates, remake revisions, public sanitization, and delete guards", () =>
	withStore((store, root) => {
		const templates = new Templates(store);
		const jobs = new Jobs(store, templates);
		const job = store.createJob(
			"/tmp/private/video.mp4",
			"file",
			jobs.options({}),
			"Local",
		);
		store.patchJob(job.id, { state: "succeeded", checkpoint: { duration: 120 } });
		const clipFile = join(root, "jobs", job.id, "clip.mp4");
		mkdirSync(join(root, "jobs", job.id), { recursive: true });
		writeFileSync(clipFile, "mp4data");

		const clip: Clip = {
			id: "clip-1",
			jobId: job.id,
			start: 10,
			end: 30,
			score: 90,
			category: "funny",
			hook: "Big play",
			title: "Old title",
			description: "Old desc",
			hashtags: ["gaming"],
			highlight_words: [],
			reason: "Good",
			words: [{ w: "hello", s: 10.5, e: 11.2 }],
			style: optionsSchema.parse({}).style,
			state: "succeeded",
			error: null,
			revision: 1,
			renderedRevision: 1,
			file: clipFile,
			retainedSource: { path: "/secret/retained.mp4", start: 5, end: 40 },
		};
		store.saveClip(clip);

		const textRes = jobs.handle({
			type: "text",
			id: clip.id,
			changes: { title: "New title", hashtags: ["#clutch", "clips"] },
		}) as { clip: Clip };
		expect(textRes.clip.title).toBe("New title");
		expect(textRes.clip.hashtags).toEqual(["clutch", "clips"]);

		const pubClip = publicClip(textRes.clip);
		expect(pubClip.file).toBe(clip.id);
		expect(pubClip.retainedSource).toBeUndefined();
		expect(pubClip.trimBounds).toEqual({ start: 5, end: 40 });

		const pubJob = publicJob(store.job(job.id)!, 2, false);
		expect(pubJob.source).toBe("");

		deleteJobFiles(store, job.id);
		expect(Bun.file(clipFile).size).toBe(0);
	}));

test("ImportDrafts validates URLs, rejects channels, and stages files without leaking paths", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-imports-"));
	const store = new Store(root);
	try {
		const sample = join(root, "sample.mp4");
		writeFileSync(sample, "0123456789");
		const drafts = new ImportDrafts(
			store,
			async () => [sample],
			async (url) => ({
				title: "Preview",
				uploader: "Creator",
				duration: 60,
				live: false,
				thumbnail: "",
				url,
			}),
		);
		expect(importUrl("Check https://youtu.be/dQw4w9WgXcQ!")).toBe(
			"https://youtu.be/dQw4w9WgXcQ",
		);
		expect(() => importUrl("https://www.twitch.tv/somechannel")).toThrow();

		const picked = await drafts.pick([], 0);
		expect(picked.files).toHaveLength(1);
		expect(JSON.stringify(picked)).not.toContain(sample);

		const response = rangeResponse(
			sample,
			new Request("http://local/x", {
				headers: { range: "bytes=0-3" },
			}),
		);
		expect(response.status).toBe(206);
		expect(await response.text()).toBe("0123");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("AppService validates settings and friendly redacts machine paths", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-service-"));
	const store = new Store(root);
	try {
		const service = new AppService(store, new Tools(store, []), {
			pickFiles: async () => [],
			pickFolder: async () => null,
			openPath: () => {},
		});
		const ok = await service.action({
			type: "saveSettings",
			settings: { theme: "dark", translucency: 80, alwaysTransparent: true },
		});
		expect(ok.ok).toBe(true);
		const bad = await service.action({
			type: "saveSettings",
			settings: { unknownKey: true },
		});
		expect(bad.ok).toBe(false);
		const width = (sidebarWidth: unknown) =>
			service.action({ type: "saveSettings", settings: { sidebarWidth } });
		expect((await width(300)).ok).toBe(true);
		expect((await width(20)).ok).toBe(false);
		expect(
			friendly(new Error("ERROR: [yt] Failed at /Users/alice/secret/file.mp4")),
		).toBe("Failed at [file]");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("setupTools keeps going past a failed download and records each cause", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-tools-"));
	const store = new Store(root);
	const unreachable = (id: string) => ({
		id,
		version: "1",
		url: `http://127.0.0.1:9/${id}.tar.gz`,
		sha256: "0".repeat(64),
		archive: "tar.gz" as const,
		entry: id,
		license: "MIT",
		source: "fixture",
	});
	try {
		const tools = new Tools(store, [unreachable("ffmpeg"), unreachable("yt-dlp")]);
		const service = new AppService(store, tools, {
			pickFiles: async () => [],
			pickFolder: async () => null,
			openPath: () => {},
		});
		const result = await service.action({ type: "setupTools" });
		expect(result).toEqual({
			ok: false,
			error: "2 tools failed to install. The cause is shown under each one.",
		});
		for (const id of ["ffmpeg", "yt-dlp"]) {
			const install = tools.installs.get(id);
			expect(install?.stage).toBe("failed");
			expect(install?.error.length).toBeGreaterThan(0);
		}
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
