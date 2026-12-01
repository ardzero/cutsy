import { test, expect } from "bun:test";
import cases from "./fixtures/listen.json";
import { listen, NoSpeech } from "../src/bun/backend/brain/listen";
import type { AIClient } from "../src/bun/backend/ai";
const options = {
	audio: { data: "fixture-base64", mime: "audio/wav" },
	pcm: null,
	duration: 50,
	start: 5,
	end: 25,
	minLength: 15,
	maxLength: 30,
	title: "Synthetic title",
	why: "Fixture reason",
	hook: "Earlier heading",
	spoken: "en",
	signal: new AbortController().signal,
	jobId: "fixture",
};
test("listening prompts, payoff cuts and aligned captions match the reference", async () => {
	for (const item of cases) {
		const ai = {
			async canHear() {
				return true;
			},
			async generate(
				prompt: string,
				_schema: unknown,
				_purpose: string,
				request: { temperature: number; audio: unknown },
			) {
				expect(prompt).toBe(item.prompt);
				expect(request.temperature).toBe(0.15);
				expect(request.audio).toEqual(options.audio);
				return item.response;
			},
		} as unknown as AIClient;
		expect(
			await listen(ai, {
				...options,
				local: item.local,
				near: item.near,
				heading: item.heading,
			}),
		).toEqual(item.output);
	}
});
test("unavailable audio capability and no speech are explicit", async () => {
	const unavailable = {
		async canHear() {
			return false;
		},
	} as unknown as AIClient;
	await expect(listen(unavailable, options)).rejects.toThrow("can't listen");
	const silence = {
		async canHear() {
			return true;
		},
		async generate() {
			return { ...cases[0]!.response, phrases: [] };
		},
	} as unknown as AIClient;
	await expect(listen(silence, options)).rejects.toBeInstanceOf(NoSpeech);
});
