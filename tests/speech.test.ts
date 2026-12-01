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
