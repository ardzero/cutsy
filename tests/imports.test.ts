import { test, expect } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../src/bun/backend/store";
import { ImportDrafts, importUrl } from "../src/bun/backend/imports";
import { optionsSchema } from "../src/shared/model";
import { pickLinks, isChannel } from "../src/shared/import-links";
function fixture() {
	const root = mkdtempSync(join(tmpdir(), "cutsy-imports-"));
	const store = new Store(root);
	const paths = Array.from({ length: 6 }, (_, i) => join(root, `video-${i}.mp4`));
	for (const path of paths) writeFileSync(path, "synthetic fixture");
	const drafts = new ImportDrafts(
		store,
		async () => paths,
		async () => ({
			title: "Fixture",
			uploader: "Synthetic",
			duration: 42,
			live: false,
			url: "https://example.com/direct",
			thumbnail: "https://example.com/image.jpg",
		}),
	);
	return {
		store,
		drafts,
		paths,
		close() {
			store.close();
			rmSync(root, { recursive: true, force: true });
		},
	};
}
test("native selections stay drafts, expose no file paths and queue only on confirmation", async () => {
	const f = fixture();
	try {
		const result = await f.drafts.pick([], 1);
		expect(result.files).toHaveLength(4);
		expect(result.skipped).toBe(2);
		expect(JSON.stringify(result)).not.toContain(f.paths[0]);
		expect(f.store.jobs()).toHaveLength(0);
		const first = result.files[0]!;
		expect(f.drafts.path(first.id)).toBe(f.paths[0]);
		const jobs = f.drafts.queue(
			[first.id],
			["youtu.be/abcdefghijk"],
			optionsSchema.parse({}),
		);
		expect(jobs).toHaveLength(2);
		expect(jobs[0]!.source).toBe(f.paths[0]);
		expect(jobs[1]!.source).toBe("https://youtu.be/abcdefghijk");
		expect(f.drafts.path(first.id)).toBeUndefined();
		expect(() => f.drafts.queue([first.id], [], optionsSchema.parse({}))).toThrow(
			"expired",
		);
	} finally {
		f.close();
	}
});
test("invalid batches create no partial jobs and removal never deletes the source", async () => {
	const f = fixture();
	try {
		const result = await f.drafts.pick([], 0);
		const id = result.files[0]!.id;
		expect(() =>
			f.drafts.queue([id], ["https://example.com/private"], optionsSchema.parse({})),
		).toThrow();
		expect(f.store.jobs()).toHaveLength(0);
		expect(f.drafts.path(id)).toBeDefined();
		f.drafts.discard(id);
		expect(await Bun.file(f.paths[0]!).exists()).toBe(true);
		expect(f.drafts.path(id)).toBeUndefined();
	} finally {
		f.close();
	}
});
test("batch limits include queued work and duplicate selections do not create duplicate drafts", async () => {
	const f = fixture();
	try {
		const selected = await f.drafts.pick([], 0);
		const again = await f.drafts.pick(
			selected.files.map((file) => file.id),
			0,
		);
		expect(again.files).toHaveLength(0);
		for (let i = 0; i < 5; i++)
			f.store.createJob("fixture.mp4", "file", optionsSchema.parse({}), "Fixture");
		expect(() =>
			f.drafts.queue([selected.files[0]!.id], [], optionsSchema.parse({})),
		).toThrow("in progress");
		expect(f.drafts.path(selected.files[0]!.id)).toBeDefined();
	} finally {
		f.close();
	}
});
test("shared links normalize share text, deduplicate and reject channels and unsafe hosts", () => {
	expect(pickLinks("Watch youtu.be/abcdefghijk. https://youtu.be/abcdefghijk!")).toEqual([
		"https://youtu.be/abcdefghijk",
	]);
	expect(isChannel("https://www.youtube.com/@creator/live")).toBe(true);
	expect(isChannel("https://twitch.tv/channel")).toBe(true);
	expect(() => importUrl("https://kick.com/channel")).toThrow("channel");
	expect(() => importUrl("https://youtube.com.evil.example/private")).toThrow();
	expect(() => importUrl("http://youtu.be/abcdefghijk")).toThrow("HTTPS");
});
test("link preview returns the submitted URL rather than signed media URLs", async () => {
	const f = fixture();
	try {
		expect(await f.drafts.preview("youtu.be/abcdefghijk")).toMatchObject({
			url: "https://youtu.be/abcdefghijk",
			duration: 42,
			title: "Fixture",
		});
		expect(f.store.jobs()).toHaveLength(0);
	} finally {
		f.close();
	}
});

test("draft video capabilities support ranges and stop working when a selection is discarded", async () => {
	const { startAssetServer } = await import("../src/bun/backend/assets");
	const f = fixture();
	const assets = startAssetServer(f.store, (id) => f.drafts.path(id));
	try {
		const selected = await f.drafts.pick([], 0);
		const id = selected.files[0]!.id;
		const url = assets.url("draft", id);
		const response = await fetch(url, { headers: { range: "bytes=0-3" } });
		expect(response.status).toBe(206);
		expect(response.headers.get("content-type")).toBe("video/mp4");
		expect(await response.text()).toBe("synt");
		expect((await fetch(url.split("?")[0]!)).status).toBe(404);
		f.drafts.discard(id);
		expect((await fetch(url)).status).toBe(404);
	} finally {
		assets.server.stop(true);
		f.close();
	}
});
test("a dropped video queues only when complete and survives draft cleanup", async () => {
	const f = fixture();
	try {
		const file = { id: crypto.randomUUID(), name: "game.mp4", size: 6 };
		const first = { ...file, offset: 0, base64: Buffer.from("abc").toString("base64") };
		expect(f.drafts.dropChunk(first)).toBeNull();
		expect(f.drafts.path(file.id)).toBeUndefined();
		expect(() => f.drafts.dropChunk(first)).toThrow("Restart");
		expect(
			f.drafts.dropChunk({
				...file,
				offset: 3,
				base64: Buffer.from("def").toString("base64"),
			}),
		).toEqual(file);
		const staged = f.drafts.path(file.id)!;
		const [job] = f.drafts.queue([file.id], [], optionsSchema.parse({}));
		expect(await Bun.file(staged).exists()).toBe(false);
		expect(await Bun.file(f.store.job(job!.id)!.source).text()).toBe("abcdef");
	} finally {
		f.close();
	}
});
