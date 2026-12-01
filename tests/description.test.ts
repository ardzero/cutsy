import { test, expect } from "bun:test";
import fixtures from "./fixtures/description.json";
import { describeClip } from "../src/bun/backend/brain/description";
import type { AIClient } from "../src/bun/backend/ai";

test("manual clip descriptions and retry prompts match frozen Python", async () => {
	for (const fixture of fixtures) {
		const prompts: string[] = [];
		const answers = [...fixture.answers];
		const ai = {
			generate: async (prompt: string) => {
				prompts.push(prompt);
				return answers.shift();
			},
		} as unknown as AIClient;
		expect(
			await describeClip(
				ai,
				{ ...fixture.input, mode: "manual" },
				new AbortController().signal,
			),
		).toEqual({ start: 0, end: 0, ...fixture.output });
		expect(prompts).toEqual(fixture.prompts);
	}
});
test("refresh rejects sparse speech and unusable answers", async () => {
	const ai = { generate: async () => [] } as unknown as AIClient;
	await expect(
		describeClip(
			ai,
			{ mode: "refresh", text: "too short" },
			new AbortController().signal,
		),
	).rejects.toThrow("Too few words");
	await expect(
		describeClip(
			ai,
			{ mode: "refresh", text: "we said four words" },
			new AbortController().signal,
		),
	).rejects.toThrow("without a usable title");
});

test("manual descriptions retry an empty object before using the fallback", async () => {
	for (const first of [{}, [{}]]) {
		let calls = 0;
		const ai = {
			generate: async () => {
				calls += 1;
				return calls === 1 ? first : { title: "A usable title" };
			},
		} as unknown as AIClient;
		const result = await describeClip(
			ai,
			{ mode: "manual", text: "we said four words" },
			new AbortController().signal,
		);
		expect(calls).toBe(2);
		expect(result.title).toBe("A usable title");
	}
});
