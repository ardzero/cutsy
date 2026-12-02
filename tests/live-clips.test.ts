import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { RollingBuffer } from "../src/bun/backend/live/buffer";
import { manualSpan, retainLiveClip } from "../src/bun/backend/live/clips";

test("manual retained clip pins boundary pieces until its atomic copy finishes", async () => {
	const directory = mkdtempSync(join(tmpdir(), "cutsy-clip-boundary-"));
	try {
		for (let i = 0; i < 3; i++)
			writeFileSync(join(directory, `p01_0000${i}.ts`), "fixture");
		writeFileSync(
			join(directory, "p01.csv"),
			"p01_00000.ts,0,6\np01_00001.ts,6,12\np01_00002.ts,12,18\n",
		);
		const buffer = new RollingBuffer(directory);
		await buffer.scan(async () => 6);
		const output = join(directory, "clip.ts");
		const retained = await retainLiveClip(
			buffer,
			4,
			10,
			output,
			"fixture",
			undefined,
			async (command) => {
				buffer.retain(0);
				expect(existsSync(join(directory, "p01_00000.ts"))).toBe(true);
				expect(existsSync(join(directory, "p01_00001.ts"))).toBe(true);
				writeFileSync(command.at(-1)!, "retained");
				return { stdout: "", stderr: "" };
			},
		);
		expect(retained).toEqual({ path: output, start: 0, end: 12 });
		buffer.retain(0);
		expect(existsSync(join(directory, "p01_00000.ts"))).toBe(false);
		expect(readdirSync(directory).some((name) => name.endsWith(".concat"))).toBe(false);
		expect(manualSpan(16000 * 20, 18, 8)).toEqual({ start: 10, end: 18 });
		await expect(retainLiveClip(buffer, 0, 10, output, "fixture")).rejects.toThrow();
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("audio alignment votes ignore punctuation and require four agreeing matches", async () => {
	const { alignLiveAudio, cutAlignedLiveClip } =
		await import("../src/bun/backend/live/clips");
	const heard = ["Don't", "forget", "this", "moment"].map((w, s) => ({ w, s, e: s + 1 }));
	const words = heard.map((word) => ({
		...word,
		w: word.w.toUpperCase() + "!",
		s: word.s + 30,
		e: word.e + 30,
	}));
	expect(alignLiveAudio(heard, words, 10, 8)).toBe(30);
	expect(alignLiveAudio(heard.slice(0, 3), words, 10, 8)).toBe(10);
	const cuts: number[][] = [],
		fixes: number[] = [];
	const result = await cutAlignedLiveClip(
		{ start: 40, end: 50 },
		0,
		async (a, b) => {
			cuts.push([a, b]);
			return { path: "/private/tmp/cutsy-drift-test-absent.ts", start: a, end: b };
		},
		async (_source, guess) => guess + (cuts.length === 1 ? 20 : 0),
		(fix) => fixes.push(fix),
	);
	expect(cuts).toEqual([
		[40, 50],
		[20, 30],
	]);
	expect(fixes).toEqual([20, 20]);
	expect(result.start).toBe(40);
	expect(result.end).toBe(50);
});

test("manual live clips use mocked AI through the existing description step", async () => {
	const { Store } = await import("../src/bun/backend/store");
	const { optionsSchema } = await import("../src/shared/model");
	const { submitLiveClip } = await import("../src/bun/backend/live/manual");
	const { chmodSync, mkdirSync } = await import("node:fs");
	const root = mkdtempSync(join(tmpdir(), "cutsy-manual-description-"));
	const store = new Store(root);
	try {
		const bufferFolder = join(root, "buffer");
		mkdirSync(bufferFolder);
		writeFileSync(join(bufferFolder, "p01_00000.ts"), "fixture");
		writeFileSync(join(bufferFolder, "p01.csv"), "p01_00000.ts,0,12\n");
		const buffer = new RollingBuffer(bufferFolder);
		await buffer.scan(async () => 12);
		const ffmpeg = join(root, "copy-fixture");
		writeFileSync(
			ffmpeg,
			'#!/bin/sh\nfor arg do target="$arg"; done\nprintf fixture > "$target"\n',
		);
		chmodSync(ffmpeg, 0o755);
		const job = store.createJob(
			"fixture",
			"live",
			optionsSchema.parse({}),
			"Live fixture",
		);
		store.patchJob(job.id, { checkpoint: { live: { elapsed: 12 } } });
		store.set(
			`internal.transcript.${job.id}`,
			["Four", "spoken", "words", "here"].map((w, s) => ({ w, s: s + 2, e: s + 3 })),
		);
		const id = crypto.randomUUID();
		store.db
			.query(
				"INSERT INTO live_commands(id,job_id,kind,seconds,state) VALUES(?,?,'clip',12,'queued')",
			)
			.run(id, job.id);
		let called = 0;
		await submitLiveClip(
			store,
			{ path: () => ffmpeg } as never,
			job,
			{ buffer } as never,
			new AbortController().signal,
			true,
			{
				speech: { transcribe: async () => [] } as never,
				ai: {
					generate: async () => {
						called++;
						return [
							{
								title: "Described manual moment",
								hook: "A useful hook",
								description: "Mocked description",
								score: 80,
								category: "other",
							},
						];
					},
				} as never,
			},
		);
		expect(called).toBe(1);
		expect(store.clip(id)?.title).toBe("Described manual moment");
		expect(store.clip(id)?.description).toBe("Mocked description");
		expect(store.clip(id)?.asked).toBe(true);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
