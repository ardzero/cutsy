import { test, expect } from "bun:test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { optionsSchema } from "../src/shared/model";
import { LiveAnalysis } from "../src/bun/backend/live/analysis";
import { ChatSignals } from "../src/bun/backend/live/chat-signals";
import { judgeTranscript, judgeSignals } from "../src/bun/backend/brain";
import type { AIClient } from "../src/bun/backend/ai";
import type { Speech } from "../src/bun/backend/speech";

test("live analysis durably consumes PCM once across replay and reconstruction", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-live-analysis-"));
	const store = new Store(root);
	try {
		const job = store.createJob(
			"https://twitch.tv/fixture",
			"live",
			optionsSchema.parse({}),
			"fixture",
		);
		const speech = { transcribe: async () => [] } as unknown as Speech;
		const ai = {
			generate: async () => {
				throw Error("silence must not call AI");
			},
		} as unknown as AIClient;
		const make = () =>
			new LiveAnalysis(
				store,
				job,
				speech,
				ai,
				new ChatSignals(),
				root,
				new AbortController().signal,
			);
		let analysis = make();
		await analysis.consume(Buffer.alloc(160000), 0);
		await analysis.consume(Buffer.alloc(32000), 0);
		analysis = make();
		await analysis.consume(Buffer.alloc(160000), 0);
		await analysis.tick();
		const state = JSON.parse(readFileSync(join(root, "analysis.json"), "utf8"));
		expect(state.samples).toBe(80000);
		expect(state.base).toBeGreaterThan(0);
		expect(state.words).toEqual([]);
		expect(Buffer.from(state.pending, "base64").length).toBe(160000 - state.base * 2);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
test("reaction judge prompt receives signals independently", async () => {
	let prompt = "";
	const ai = {
		generate: async (value: string) => {
			prompt = value;
			return [];
		},
	} as unknown as AIClient;
	expect(
		await judgeSignals(
			ai,
			[0, 1, 3, 0, 1, 0, 1, 0, 1, 0],
			[1, 4, 8, 0, 0, 0, 0, 0, 0, 0],
			20,
			23,
			new AbortController().signal,
			"job",
		),
	).toEqual([]);
	expect(prompt).toContain("20");
	expect(prompt).toContain("C=8");
	expect(prompt).not.toContain("{lines}");
});

test("words judge accepts a complete fixture moment across sentence boundaries", async () => {
	const words = Array.from({ length: 60 }, (_, i) => ({
		w: i % 4 === 3 ? "fixture." : "fixture",
		s: i / 4,
		e: (i + 1) / 4,
	}));
	const ai = {
		generate: async () => [
			{
				start: 0,
				end: 15,
				score: 95,
				title: "Fixture",
				category: "other",
				reason: "Fixture",
			},
		],
	} as unknown as AIClient;
	const picks = await judgeTranscript(
		ai,
		words,
		0,
		15,
		"Fixture",
		optionsSchema.parse({ minLength: 10, maxLength: 30 }),
		[],
		new AbortController().signal,
		"fixture",
	);
	expect(picks).toHaveLength(1);
	expect(picks[0]!.score).toBe(95);
});

test("loudness keeps exact seconds across partial reads and restart", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-levels-"));
	const store = new Store(root);
	try {
		const job = store.createJob(
			"https://twitch.tv/fixture",
			"live",
			optionsSchema.parse({}),
			"fixture",
		);
		const make = () =>
			new LiveAnalysis(
				store,
				job,
				{} as Speech,
				{} as AIClient,
				new ChatSignals(),
				root,
				new AbortController().signal,
			);
		const pcm = Buffer.alloc(64000);
		for (let i = 32000; i < pcm.length; i += 2) pcm.writeInt16LE(16384, i);
		await make().consume(pcm.subarray(0, 40000), 0);
		await make().consume(pcm.subarray(40000), 20000);
		const state = JSON.parse(readFileSync(join(root, "analysis.json"), "utf8"));
		expect(state.levels).toHaveLength(2);
		expect(state.levels[0]).toBeCloseTo(-100, 5);
		expect(state.levels[1]).toBeCloseTo(-6.0205999115, 5);
		expect(state.levelPending).toBe("");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("long-interval check queues two nonoverlapping candidates and publishes verdicts", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-candidates-"));
	const store = new Store(root);
	try {
		const job = store.createJob(
			"https://twitch.tv/fixture",
			"live",
			optionsSchema.parse({}),
			"fixture",
		);
		store.patchJob(job.id, {
			checkpoint: {
				liveSettings: { ai_every_min: 3, min_len: 10, max_len: 30, min_gap_min: 0 },
			},
		});
		const words = Array.from({ length: 120 }, (_, i) => ({
			w: i % 4 === 3 ? "fixture." : "fixture",
			s: 150 + i / 4,
			e: 150 + (i + 1) / 4,
		}));
		const { atomicJson } = await import("../src/bun/backend/live/capture");
		atomicJson(join(root, "analysis.json"), {
			samples: 184 * 16000,
			pending: Buffer.alloc(160000).toString("base64"),
			base: 179 * 16000,
			words,
			levels: Array(184).fill(-20),
			checked: 0,
			lastTrigger: -60,
			lastSpike: -60,
			spike: null,
			said: null,
		});
		const candidates = [
			{ start: 150, end: 162 },
			{ start: 164, end: 177 },
			{ start: 151, end: 163 },
		].map((p) => ({
			...p,
			score: 95,
			title: "Fixture",
			category: "other",
			reason: "Fixture",
		}));
		const ai = {
			generate: async (_prompt: string, _schema: unknown, purpose: string) =>
				purpose.includes("reaction")
					? [{ start: 150, end: 180, score: 95, reason: "Fixture" }]
					: candidates,
		} as unknown as AIClient;
		await new LiveAnalysis(
			store,
			job,
			{ transcribe: async () => [] } as unknown as Speech,
			ai,
			new ChatSignals(),
			root,
			new AbortController().signal,
		).tick();
		expect(
			store.db.query("SELECT id FROM live_commands WHERE job_id=?").all(job.id),
		).toHaveLength(2);
		expect(store.get<object[]>(`internal.liveVerdicts.${job.id}`, [])).toHaveLength(2);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("verdict history covers triggers, gaps, AI errors and retains the newest six", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-verdicts-"));
	const store = new Store(root);
	try {
		const { atomicJson } = await import("../src/bun/backend/live/capture");
		const job = store.createJob(
			"https://twitch.tv/fixture",
			"live",
			optionsSchema.parse({}),
			"Fixture",
		);
		store.patchJob(job.id, {
			checkpoint: {
				liveSettings: { ai_every_min: 3, min_len: 10, max_len: 30, min_gap_min: 1 },
			},
		});
		const words = Array.from({ length: 120 }, (_, i) => ({
			w: i % 4 === 3 ? "fixture." : "fixture",
			s: 150 + i / 4,
			e: 150 + (i + 1) / 4,
		}));
		let failure = false;
		const ai = {
			generate: async (_prompt: string, _schema: unknown, purpose: string) => {
				if (failure) throw Error("fixture judge failed");
				return purpose.includes("reaction")
					? [{ start: 150, end: 180, score: 95 }]
					: [
							{
								start: 150,
								end: 162,
								score: 95,
								title: "Fixture",
								category: "other",
								reason: "Fixture",
							},
						];
			},
		} as unknown as AIClient;
		const check = async () => {
			atomicJson(join(root, "analysis.json"), {
				samples: 184 * 16000,
				pending: Buffer.alloc(160000).toString("base64"),
				base: 179 * 16000,
				words,
				levels: Array(184).fill(-20),
				checked: 0,
				lastTrigger: -60,
				lastSpike: -60,
				spike: null,
				said: 166.5,
			});
			await new LiveAnalysis(
				store,
				job,
				{ transcribe: async () => [] } as unknown as Speech,
				ai,
				new ChatSignals(),
				root,
				new AbortController().signal,
			).tick();
			return store.get<
				{
					t: number;
					transcript: number | null;
					reaction: number | null;
					trigger: string | null;
					result: string;
				}[]
			>(`internal.liveVerdicts.${job.id}`, []);
		};
		let history = await check();
		expect(history[0]).toEqual({
			t: 182,
			transcript: 95,
			reaction: 95,
			trigger: 'Someone said "clip"',
			result: "Clipped: both judges agreed",
		});
		// A pending nonoverlapping pick is still subject to the configured start-time gap.
		store.db.query("DELETE FROM live_commands WHERE job_id=?").run(job.id);
		store.set("internal.livePick.gap", { start: 140, end: 142, score: 95 });
		store.db
			.query(
				"INSERT INTO live_commands(id,job_id,kind,seconds,state) VALUES('gap',?,'clip',2,'queued')",
			)
			.run(job.id);
		history = await check();
		expect(history.at(-1)?.result).toBe("Too close to the last clip");
		failure = true;
		for (let i = 0; i < 7; i++) history = await check();
		expect(history).toHaveLength(6);
		expect(
			history.every(
				(v) =>
					v.result === "AI error: fixture judge failed" &&
					v.trigger === 'Someone said "clip"' &&
					v.transcript === null &&
					v.reaction === null,
			),
		).toBe(true);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
