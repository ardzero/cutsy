import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { AIClient } from "../src/bun/backend/ai";
import { parseWordTimes, WordTiming } from "../src/bun/backend/ai/timing";
import fixture from "./fixtures/word-times.json";
class TimingClient extends AIClient {
	override async key() {
		return "synthetic";
	}
}
test("word annotations and thought-token accounting match frozen Python outputs", () => {
	expect(parseWordTimes(fixture.response)).toEqual(fixture.expected);
	expect(() =>
		parseWordTimes({
			steps: [
				{
					content: [
						{
							annotations: [
								{
									type: "word_info",
									text: "bad",
									start_offset: "NaNs",
									end_offset: "2s",
								},
							],
						},
					],
				},
			],
		}),
	).toThrow();
});
test("timing uses Interactions, validates language and closes its daily-limit circuit", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-timing-"));
	const store = new Store(root);
	const previous = process.env.CUTSY_AI_TIMING_MODEL;
	let count = 0;
	try {
		process.env.CUTSY_AI_TIMING_MODEL = "fixture-model";
		store.set("ai", {
			provider: "gemini",
			models: ["text-model"],
			baseUrl: "https://fixture.example/v1beta/models",
		});
		const client = new TimingClient(store, (async (input, init) => {
			count++;
			expect(String(input)).toBe("https://fixture.example/v1beta/interactions");
			expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("synthetic");
			const body = JSON.parse(String(init?.body));
			expect(body.model).toBe("models/fixture-model");
			expect(body.generation_config.transcription_config.language_codes).toEqual(["ar"]);
			return count === 1
				? Response.json(fixture.response)
				: Response.json({ error: { message: "daily per day quota" } }, { status: 429 });
		}) as typeof fetch);
		const timing = new WordTiming(client);
		const context = { signal: new AbortController().signal, jobId: "fixture-job" };
		expect(
			await timing.run({ data: "c3ludGhldGlj", mime: "audio/wav" }, "ar", context),
		).toEqual(fixture.expected.words);
		expect(store.usages()[0]).toMatchObject({
			purpose: "Clip: timing the words",
			input: 7,
			output: 6,
			model: "fixture-model",
		});
		await expect(
			timing.run({ data: "c3ludGhldGlj", mime: "audio/wav" }, "ar", context),
		).rejects.toThrow("daily limit");
		await expect(
			timing.run({ data: "c3ludGhldGlj", mime: "audio/wav" }, "ar", context),
		).rejects.toThrow("daily limit");
		expect(count).toBe(2);
	} finally {
		if (previous === undefined) delete process.env.CUTSY_AI_TIMING_MODEL;
		else process.env.CUTSY_AI_TIMING_MODEL = previous;
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("cancellation interrupts timing retries without another network request", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-timing-abort-"));
	const store = new Store(root);
	const previous = process.env.CUTSY_AI_TIMING_MODEL;
	let calls = 0;
	try {
		process.env.CUTSY_AI_TIMING_MODEL = "fixture-model";
		store.set("ai", {
			provider: "gemini",
			models: ["fixture"],
			baseUrl: "https://fixture.example/models",
		});
		const controller = new AbortController();
		const client = new TimingClient(store, (async () => {
			calls++;
			setTimeout(() => controller.abort(new DOMException("Cancelled", "AbortError")), 1);
			return new Response("unavailable", { status: 503 });
		}) as typeof fetch);
		await expect(
			new WordTiming(client).run({ data: "fixture", mime: "audio/wav" }, "ar", {
				signal: controller.signal,
				jobId: "fixture",
			}),
		).rejects.toThrow("Cancelled");
		expect(calls).toBe(1);
	} finally {
		if (previous === undefined) delete process.env.CUTSY_AI_TIMING_MODEL;
		else process.env.CUTSY_AI_TIMING_MODEL = previous;
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
