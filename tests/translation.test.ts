import { test, expect } from "bun:test";
import fixtures from "./fixtures/caption-translation.json";
import {
	spread,
	spreadByLength,
	translateCaptions,
	englishCaptions,
	needsTranslation,
} from "../src/bun/backend/brain/translation";
import type { AIClient } from "../src/bun/backend/ai";

test("translated word distribution matches the frozen Python reference", () => {
	for (const item of fixtures.spread)
		expect(spread(item.text, item.start, item.end)).toEqual(item.output);
	for (const item of fixtures.spreadByLength)
		expect(spreadByLength(item.text, item.start, item.end)).toEqual(item.output);
});
test("translation prompts and line timing match the frozen reference", async () => {
	for (const item of fixtures.translation) {
		const fake = {
			async generate(
				prompt: string,
				_schema: unknown,
				_purpose: string,
				options: { temperature: number },
			) {
				expect(prompt).toBe(item.prompt);
				expect(options.temperature).toBe(0.2);
				return item.response;
			},
		} as unknown as AIClient;
		expect(
			await translateCaptions(
				fake,
				item.words,
				item.lang,
				"Synthetic title",
				"Original heading",
				{ signal: new AbortController().signal, jobId: "fixture" },
			),
		).toEqual(item.output);
	}
});
test("English fallback prefers YouTube English captions and otherwise safely romanizes", async () => {
	const original = [
		{ w: "क्या", s: 0, e: 1 },
		{ w: "है", s: 1, e: 2 },
		{ w: "یار", s: 2, e: 3 },
	];
	const offline = {
		async generate() {
			throw new Error("offline");
		},
	} as unknown as AIClient;
	expect(needsTranslation("es-MX")).toBe(false);
	expect(needsTranslation("ar")).toBe(true);
	expect(
		(
			await englishCaptions(offline, original, "ar", "", {
				signal: new AbortController().signal,
				jobId: "fixture",
			})
		).map((word) => word.w),
	).toEqual(["kya", "hai", "yaar"]);
	const english = original.map((word, i) => ({
		...word,
		w: ["These", "are", "words."][i]!,
	}));
	expect(
		await englishCaptions(
			offline,
			original,
			"ar",
			"",
			{ signal: new AbortController().signal, jobId: "fixture" },
			async () => english,
		),
	).toEqual(english);
});
test("mismatched translation lines fail without replacing the original captions", async () => {
	const item = fixtures.translation[0]!;
	const fake = {
		async generate() {
			return { lines: ["one"] };
		},
	} as unknown as AIClient;
	await expect(
		translateCaptions(fake, item.words, "en", "", "", {
			signal: new AbortController().signal,
			jobId: "fixture",
		}),
	).rejects.toThrow("did not match");
});

test("fallback translation never swallows cancellation", async () => {
	const abort = {
		async generate() {
			throw new DOMException("Cancelled", "AbortError");
		},
	} as unknown as AIClient;
	const words = [
		{ w: "مرحبا", s: 0, e: 1 },
		{ w: "يا", s: 1, e: 2 },
		{ w: "عالم", s: 2, e: 3 },
	];
	await expect(
		englishCaptions(abort, words, "ar", "", {
			signal: new AbortController().signal,
			jobId: "fixture",
		}),
	).rejects.toMatchObject({ name: "AbortError" });
});
