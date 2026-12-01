import { test, expect } from "bun:test";
import fixtures from "./fixtures/alignment.json";
import { quiet, phraseWords, placeWords } from "../src/bun/backend/brain/alignment";
test("quiet cut points match the frozen Python reference", () => {
	for (const item of fixtures.quiet) {
		const pcm = Int16Array.from(
			item.amplitudes.flatMap((value) => Array(320).fill(value)),
		);
		expect(quiet(pcm, item.time, item.low, item.high)).toBe(item.output);
	}
	expect(quiet(null, 0.4, 0, 1)).toBe(0.4);
});
test("phrase distribution and local anchors match the frozen Python reference", () => {
	for (const item of fixtures.phrases)
		expect(phraseWords(item.phrases, item.duration)).toEqual(item.output);
	for (const item of fixtures.place)
		expect(placeWords(item.heard, item.local, item.start, item.end)).toEqual(item.output);
});
