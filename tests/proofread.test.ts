import { test, expect } from "bun:test";
import cases from "./fixtures/proofread.json";
import { applyProofread, fixHeard } from "../src/bun/backend/brain/proofread";
import type { AIClient } from "../src/bun/backend/ai";
test("proofreading preserves slot timing, joins and rewrite limits from upstream", async () => {
	for (const item of cases) {
		expect(applyProofread(item.words, item.answer)).toEqual(item.output);
		const fake = {
			async generate(
				prompt: string,
				_schema: unknown,
				_purpose: string,
				options: { temperature: number },
			) {
				expect(prompt).toBe(item.prompt);
				expect(options.temperature).toBe(0);
				return item.answer;
			},
		} as unknown as AIClient;
		expect(
			await fixHeard(fake, item.words, "Earlier context", "Synthetic title", {
				signal: new AbortController().signal,
				jobId: "fixture",
			}),
		).toEqual(item.output);
	}
});

test("proofreading recognizes Unicode decimal digits like the reference", async () => {
	const { default: fixtures } = await import("./fixtures/proofread-unicode.json");
	for (const fixture of fixtures)
		expect(applyProofread(fixture.words, fixture.answer)).toEqual(fixture.output);
});
