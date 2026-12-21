import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
	AIClient,
	AIError,
	eventsJSON,
	parseJSON,
	redact,
	retryDelay,
} from "../src/bun/backend/ai";
import { modelPolicy, writesText } from "../src/bun/backend/ai/discovery";
import {
	audioModelsFor,
	explainAI,
	normalizeProvider,
} from "../src/bun/backend/ai/helpers";
import { parseWordTimes } from "../src/bun/backend/ai/timing";
import { Store } from "../src/bun/backend/store";
import { UsageLedger, usageContext } from "../src/bun/backend/maintenance";

test("AI parsing, SSE extraction, redaction, and retry policy", () => {
	expect(parseJSON('```json\n{"items":[1,2,3]}\n```')).toEqual([1, 2, 3]);
	expect(parseJSON('Noise before {"a": 42} noise after')).toEqual({ a: 42 });
	expect(redact("key=secret123 failed", "secret123")).toBe("key=[secret] failed");

	const sse = [
		'data: {"choices":[{"delta":{"content":"{\\"items\\":["}}]}',
		'data: {"choices":[{"delta":{"content":"\\"ok\\"]}"}}],"usage":{"prompt_tokens":5,"completion_tokens":2}}',
		"data: [DONE]",
	].join("\n");
	const parsed = eventsJSON(sse);
	expect((parsed.choices as { message: { content: string } }[])[0]?.message.content).toBe(
		'{"items":["ok"]}',
	);

	expect(retryDelay(new AIError("rate", 429), 0, false)).toBe(20000);
	expect(retryDelay(new AIError("rate", 429), 0, true)).toBe(15000);
	expect(retryDelay(new AIError("daily", 429, undefined, true), 0)).toBeNull();
	expect(retryDelay(new AIError("bad", 400), 0)).toBeNull();
});

test("AI provider aliases, problem messages, model ranking, and word timing", () => {
	expect(normalizeProvider("Claude")).toBe("anthropic");
	expect(normalizeProvider("google")).toBe("gemini");

	const cfg = { provider: "gemini" as const, models: ["gemini-2.5-flash"], baseUrl: "" };
	expect(explainAI(new Error("HTTP 401 unauthorized"), cfg)).toContain("refused the key");
	expect(explainAI(new Error("HTTP 503 unavailable"), cfg)).toContain("very busy");
	expect(explainAI(new Error("HTTP 429 quota exceeded"), cfg)).toContain("limit");

	expect(writesText("whisper-large")).toBe(false);
	expect(writesText("gemini-2.5-flash")).toBe(true);
	const ordered = modelPolicy([
		"gpt-5-preview",
		"gpt-4.1-mini",
		"gpt-4.1",
		"whisper-1",
		"gpt-4.1-mini",
	]);
	expect(ordered).toEqual(["gpt-4.1-mini", "gpt-4.1", "gpt-5-preview"]);

	expect(
		audioModelsFor(cfg, {
			CUTSY_AI_PROVIDER: "gemini",
			CUTSY_AI_AUDIO_MODELS: "gemini-2.5-pro, gemini-2.5-flash",
		}),
	).toEqual(["gemini-2.5-pro", "gemini-2.5-flash"]);

	const timed = parseWordTimes({
		steps: [
			{
				content: [
					{
						annotations: [
							{
								type: "word_info",
								text: "Hello",
								start_offset: "1.2s",
								end_offset: "1.5s",
							},
							{ type: "other", text: "skip" },
						],
					},
				],
			},
		],
		usage: { total_input_tokens: 10, total_output_tokens: 4, total_thought_tokens: 2 },
	});
	expect(timed.words).toEqual([{ w: "Hello", s: 1.2, e: 1.5 }]);
	expect(timed.output).toBe(6);
});

test("AIClient generates structured output with mock fetch and records usage", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-ai-"));
	const store = new Store(root);
	try {
		store.set("ai", { provider: "ollama", models: ["llama3"], baseUrl: "" });
		const fetcher = (async () =>
			new Response(
				JSON.stringify({
					choices: [
						{ message: { content: JSON.stringify({ items: ["hello", "world"] }) } },
					],
					usage: { prompt_tokens: 12, completion_tokens: 8 },
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			)) as unknown as typeof fetch;

		const client = new AIClient(store, fetcher, async () => {});
		const out = await usageContext.run({ creator: "c1", where: "Demo" }, () =>
			client.generate("Say hi", z.array(z.string()), "Test call"),
		);
		expect(out).toEqual(["hello", "world"]);

		const ledger = new UsageLedger(store);
		const summary = ledger.summary({ c1: "Streamer One" });
		expect(summary.calls_total).toBe(1);
		expect(summary.tokens_total).toBe(20);
		expect(summary.by_creator[0]?.[0]).toBe("Streamer One");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
