import { test, expect } from "bun:test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { optionsSchema } from "../src/shared/model";
import { LiveAnalysis } from "../src/bun/backend/live/analysis";
import { ChatSignals } from "../src/bun/backend/live/chat-signals";
import { judgeSignals } from "../src/bun/backend/brain";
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
			[0, 1, 3],
			[1, 4, 8],
			20,
			23,
			new AbortController().signal,
			"job",
		),
	).toEqual([]);
	expect(prompt).toContain("20");
	expect(prompt).toContain("people 8");
	expect(prompt).not.toContain("{lines}");
});
