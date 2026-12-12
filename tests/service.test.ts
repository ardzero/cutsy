import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Tools } from "../src/bun/backend/tools";
import { AppService } from "../src/bun/backend/service";
import { optionsSchema, type Action } from "../src/shared/model";
import { rangeResponse } from "../src/bun/backend/assets";
function fixture() {
	const root = mkdtempSync(join(tmpdir(), "cutsy-service-"));
	const store = new Store(root);
	const service = new AppService(store, new Tools(store, []), {
		async pickFiles() {
			return ["/fixture/video.mp4"];
		},
		async pickFolder() {
			return null;
		},
		openPath() {},
	});
	return {
		root,
		store,
		service,
		close() {
			store.close();
			rmSync(root, { recursive: true, force: true });
		},
	};
}
test("native file imports enter the durable queue with AI configured", async () => {
	const f = fixture();
	try {
		f.service.ai.ready = async () => true;
		const result = await f.service.action({
			type: "importFiles",
			options: optionsSchema.parse({}),
		});
		expect(result.ok).toBe(true);
		expect(f.store.jobs()[0]).toMatchObject({
			kind: "file",
			state: "queued",
			source: "/fixture/video.mp4",
		});
	} finally {
		f.close();
	}
});
test("RPC rejects unknown settings and invalid URL hosts", async () => {
	const f = fixture();
	try {
		expect(
			(
				await f.service.action({
					type: "saveSettings",
					settings: { "internal.secret": "bad" },
				})
			).ok,
		).toBe(false);
		expect(
			(
				await f.service.action({
					type: "importUrl",
					url: "https://localhost/internal",
					options: optionsSchema.parse({}),
				})
			).ok,
		).toBe(false);
		expect(
			(await f.service.action({ type: "saveClip", id: "missing" } as Action)).ok,
		).toBe(false);
	} finally {
		f.close();
	}
});
test("local media serving honors valid ranges and rejects out of bounds", async () => {
	const f = fixture();
	try {
		const path = join(f.root, "fixture.mp4");
		await Bun.write(path, "0123456789");
		const response = rangeResponse(
			path,
			new Request("http://localhost/video", { headers: { Range: "bytes=2-5" } }),
		);
		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe("bytes 2-5/10");
		expect(await response.text()).toBe("2345");
		expect(
			rangeResponse(
				path,
				new Request("http://localhost/video", { headers: { Range: "bytes=100-" } }),
			).status,
		).toBe(416);
	} finally {
		f.close();
	}
});

test("clip removal rejects active rendering and keeps posting history", async () => {
	const f = fixture();
	try {
		const { pickSchema, styleSchema } = await import("../src/shared/model");
		const job = f.store.createJob(
			"/fixture.mp4",
			"file",
			optionsSchema.parse({}),
			"Fixture",
		);
		const clip = {
			...pickSchema.parse({
				start: 0,
				end: 7,
				score: 80,
				title: "Fixture",
				hook: "Watch",
			}),
			id: "fixture-clip",
			jobId: job.id,
			words: [],
			style: styleSchema.parse({}),
			state: "succeeded" as const,
			error: null,
			revision: 1,
			renderedRevision: 1,
			file: null,
		};
		f.store.saveClip(clip);
		expect((await f.service.action({ type: "deleteClip", id: clip.id })).ok).toBe(false);
		f.store.patchJob(job.id, { state: "succeeded" });
		expect((await f.service.action({ type: "deleteClip", id: clip.id })).ok).toBe(true);
		expect(f.store.clip(clip.id)).toBeUndefined();
		f.store.saveClip(clip);
		f.store.savePost({
			id: "post",
			clipId: clip.id,
			accountId: "account",
			at: Date.now(),
			state: "queued",
			data: {},
			error: null,
		});
		expect((await f.service.action({ type: "deleteClip", id: clip.id })).ok).toBe(false);
		expect(f.store.clip(clip.id)).toBeDefined();
	} finally {
		f.close();
	}
});

test("imports never queue when the AI setup preflight fails", async () => {
	const f = fixture();
	try {
		f.service.ai.ready = async () => false;
		const result = await f.service.action({
			type: "importFiles",
			options: optionsSchema.parse({}),
		});
		expect(result.ok).toBe(false);
		expect(f.store.jobs()).toHaveLength(0);
	} finally {
		f.close();
	}
});

test("rejected settings batches preserve all previous values", async () => {
	const f = fixture();
	try {
		f.store.set("theme", "dark");
		const result = await f.service.action({
			type: "saveSettings",
			settings: { theme: "light", "internal.bad": true },
		});
		expect(result.ok).toBe(false);
		expect(f.store.get("theme", "")).toBe("dark");
	} finally {
		f.close();
	}
});

test("batch import validates a single length override against inherited limits", async () => {
	const f = fixture();
	try {
		f.service.ai.ready = async () => true;
		f.store.saveEntity({
			id: "streamer",
			kind: "creator",
			name: "Streamer",
			updatedAt: 0,
			data: { min_len: 15, max_len: 120 },
		});
		const batch = {
			type: "importBatch",
			fileIds: [],
			urls: ["https://youtu.be/abcdefghijk"],
			options: { creatorId: "streamer", minLength: 90 },
		} satisfies Action;
		expect((await f.service.action(batch)).ok).toBe(true);
		expect(f.store.jobs()[0]?.options).toMatchObject({ minLength: 90, maxLength: 120 });
		expect(
			(await f.service.action({ ...batch, options: { ...batch.options, maxLength: 60 } }))
				.ok,
		).toBe(false);
		expect(f.store.jobs()).toHaveLength(1);
	} finally {
		f.close();
	}
});
