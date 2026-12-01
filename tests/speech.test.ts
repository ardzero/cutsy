import { test, expect } from "bun:test";
import fixture from "./fixtures/speech-reference.json";
import { quietChunks, SpeechFrames } from "../src/bun/backend/speech/chunks";
import { timedWords } from "../src/bun/backend/speech";

test("quiet boundaries match frozen Python outputs, including a 35 minute source", () => {
	for (const entry of fixture.chunks) {
		const frames = Array.from(
			{ length: entry.frameCount },
			(_, i) => ((i * 17) % 41) + 1,
		);
		expect(quietChunks(frames, entry.samples)).toEqual(entry.expected);
	}
});
test("word boundaries, punctuation, Arabic marks and trailing clamps match Python", () => {
	for (const entry of fixture.words)
		expect(timedWords(entry.tokens, entry.timestamps, entry.offset, entry.end)).toEqual(
			entry.expected,
		);
});
test("PCM frame reduction survives odd byte boundaries and partial frames", () => {
	const bytes = Buffer.alloc(3202);
	for (let i = 0; i < 1601; i++) bytes.writeInt16LE(i < 800 ? 16384 : 8192, i * 2);
	const collector = new SpeechFrames();
	for (let i = 0; i < bytes.length; i += 37) collector.push(bytes.subarray(i, i + 37));
	expect(collector.result()).toEqual({ frames: [0.5, 0.25], samples: 1601 });
});

test("empty and silent audio need no model and never swallow cancellation", async () => {
	const { Speech } = await import("../src/bun/backend/speech");
	const tools = {
		path: () => {
			throw new Error("missing model");
		},
	} as never;
	for (const samples of [0, 16000]) {
		const controller = new AbortController();
		const media = {
			speechFrames: async () => ({ frames: Array(samples / 800).fill(0), samples }),
		} as never;
		const speech = new Speech(tools, media);
		expect(
			await speech.transcribe("fake", "/tmp", 1, "ar", controller.signal, () => {}),
		).toEqual([]);
		controller.abort();
		await expect(
			speech.transcribe("fake", "/tmp", 1, "ar", controller.signal, () => {}),
		).rejects.toThrow();
	}
	const controller = new AbortController();
	const speech = new Speech(tools, {
		speechFrames: async () => {
			controller.abort();
			return { frames: [], samples: 0 };
		},
	} as never);
	await expect(
		speech.transcribe("fake", "/tmp", 1, "en", controller.signal, () => {}),
	).rejects.toThrow();
});

test("speech reports missing models for audible input and selects the requested language", async () => {
	const { Speech } = await import("../src/bun/backend/speech");
	const requested: string[] = [];
	const speech = new Speech(
		{
			path: (id: string) => {
				requested.push(id);
				throw new Error("missing model");
			},
		} as never,
		{
			speechFrames: async () => ({ frames: Array(20).fill(0.5), samples: 16000 }),
		} as never,
	);
	for (const language of ["ar", "unknown"])
		await expect(
			speech.transcribe(
				"fake",
				"/tmp",
				1,
				language,
				new AbortController().signal,
				() => {},
			),
		).rejects.toThrow("missing model");
	expect(requested).toEqual(["speech-ar", "speech-en"]);
});
