import { test, expect } from "bun:test";
import {
	sourceRange,
	relativeWords,
	absolutePick,
} from "../src/bun/backend/pipeline/range";
import { optionsSchema, pickSchema } from "../src/shared/model";
test("source ranges clamp to media duration and reject empty or invalid portions", () => {
	expect(sourceRange(optionsSchema.parse({ rangeStart: 10, rangeEnd: 90 }), 60)).toEqual({
		start: 10,
		end: 60,
		duration: 50,
	});
	expect(() => sourceRange(optionsSchema.parse({ rangeStart: 60 }), 60)).toThrow(
		"no video",
	);
	expect(() => optionsSchema.parse({ rangeStart: 20, rangeEnd: 10 })).toThrow(
		"after its start",
	);
	expect(() => optionsSchema.parse({ rangeStart: Infinity })).toThrow();
});
test("scout times are relative to the selected portion and renders keep source timestamps", () => {
	const words = [
		{ w: "before", s: 9, e: 10 },
		{ w: "chosen", s: 10.3, e: 11 },
		{ w: "outside", s: 30, e: 31 },
	];
	expect(relativeWords(words, 10, 30)).toEqual([{ w: "chosen", s: 0.3, e: 1 }]);
	const pick = pickSchema.parse({
		start: 0.15,
		end: 7.2,
		title: "Fixture",
		hook: "Fixture",
		score: 80,
		category: "story",
	});
	expect(absolutePick(pick, 10)).toMatchObject({ start: 10.15, end: 17.2 });
});
