import { test, expect } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../src/bun/backend/store";
import { TranscriptSource } from "../src/bun/backend/pipeline/transcript";
import { optionsSchema, type Word } from "../src/shared/model";
import type { Speech } from "../src/bun/backend/speech";
import type { Media } from "../src/bun/backend/media";
import type { Tools } from "../src/bun/backend/tools";

test("a speech failure preserves its committed chunk and resumes from that boundary", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-transcript-"));
	const store = new Store(root);
	try {
		const job = store.createJob(
			"fixture.mp4",
			"file",
			optionsSchema.parse({}),
			"Fixture",
		);
		const folder = join(root, "jobs", job.id);
		mkdirSync(folder, { recursive: true });
		const words: Word[] = [{ w: "Checkpoint", s: 1, e: 2 }];
		let attempts = 0;
		const speech = {
			transcribe: async (...args: Parameters<Speech["transcribe"]>) => {
				attempts++;
				if (attempts === 1) {
					args[5](words, 12.025);
					throw new Error("Native process interrupted");
				}
				expect(args[6]).toEqual(words);
				expect(args[7]).toBe(12.025);
				return [...words, { w: "Recovered", s: 13, e: 14 }];
			},
		} as Speech;
		const source = new TranscriptSource(
			store,
			{} as Tools,
			{} as Media,
			speech,
			(j, stage, progress, checkpoint = {}) => {
				j.checkpoint = { ...j.checkpoint, ...checkpoint };
				store.patchJob(j.id, { stage, progress, checkpoint: j.checkpoint });
			},
		);
		await expect(
			source.load(job, "fixture.mp4", folder, 25, new AbortController().signal),
		).rejects.toThrow("interrupted");
		expect(store.job(job.id)!.checkpoint.speechOffset).toBe(12.025);
		expect(store.get(`internal.transcript.${job.id}`, [])).toEqual(words);
		const result = await source.load(
			store.job(job.id)!,
			"fixture.mp4",
			folder,
			25,
			new AbortController().signal,
		);
		expect(result.map((w) => w.w)).toEqual(["Checkpoint", "Recovered"]);
		expect(await Bun.file(join(folder, "words.json")).json()).toEqual(result);
		expect(store.job(job.id)!.checkpoint.transcribed).toBe(true);
		expect(
			await source.load(
				store.job(job.id)!,
				"fixture.mp4",
				folder,
				25,
				new AbortController().signal,
			),
		).toEqual(result);
		expect(attempts).toBe(2);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
