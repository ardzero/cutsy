import { test, expect } from "bun:test";
import fixtures from "./fixtures/brain-parity.json";
import { toRoman } from "../src/bun/backend/brain/roman";
import {
	makeLines,
	loudZscore,
	sentenceEnds,
	snapTimes,
} from "../src/bun/backend/brain/signals";

test("Romanization matches frozen upstream on synthetic multilingual text", () => {
	for (const item of fixtures.roman)
		expect(toRoman(item.input), item.input).toBe(item.output);
});
test("caption lines and loudness match frozen upstream", () => {
	for (const item of fixtures.signals) {
		const z = loudZscore(item.db);
		z.forEach((value, i) => expect(value).toBeCloseTo(item.z[i]!, 10));
		expect(makeLines(item.words, z)).toEqual(item.lines);
		expect(sentenceEnds(item.words)).toEqual(item.ends);
	}
});
test("sentence snapping matches frozen upstream for punctuated and unpunctuated speech", () => {
	for (const item of fixtures.snap)
		expect(
			snapTimes(
				item.clip,
				makeLines(item.words),
				item.words,
				item.min,
				item.max,
				item.duration,
			),
		).toEqual(item.output);
});
