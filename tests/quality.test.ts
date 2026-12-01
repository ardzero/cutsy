import { expect, test } from "bun:test";
import fixtures from "./fixtures/quality.json";
import {
	bucketMotion,
	staticRanges,
	staticOverlap,
	rejectStatic,
	type MotionPair,
	type TimeRange,
} from "../src/bun/backend/quality";

test("static ranges and overlap equal frozen reference outputs", () => {
	for (const fixture of fixtures) {
		expect(staticRanges(fixture.pairs as MotionPair[])).toEqual(fixture.ranges);
		for (const check of fixture.checks)
			expect(staticOverlap(check.start, check.end, fixture.ranges as TimeRange[])).toBe(
				check.overlap,
			);
	}
});
test("bucket accumulation discards only the initial blended frame", () => {
	expect(
		bucketMotion([
			[0, 99],
			[0.5, 1],
			[1, 3],
			[2, 7],
		]),
	).toEqual([
		[0, 2],
		[2, 7],
	]);
	expect(bucketMotion([[0, 3]])).toEqual([[0, 3]]);
});
test("static rejection requires strictly more than half, with a one second floor", () => {
	expect(rejectStatic(0, 10, [[0, 5]])).toBe(false);
	expect(rejectStatic(0, 10, [[0, 6]])).toBe(true);
	expect(rejectStatic(0, 0.4, [[0, 0.4]])).toBe(false);
});
