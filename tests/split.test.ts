import { expect, test } from "bun:test";
import fixtures from "./fixtures/split.json";
import {
	build,
	cuts,
	layoutOf,
	graph,
	capPlaces,
	type Face,
	type SplitPlan,
} from "../src/bun/backend/split";
test("speaker crop math, cuts, graphs and caption places equal reference", () => {
	for (const x of fixtures.layouts)
		expect(layoutOf(x.people as Face[], 1920, 1080)).toEqual({
			mode: x.mode,
			boxes: x.boxes,
		});
	for (const x of fixtures.cuts) expect(cuts(x.diffs)).toEqual(x.output);
	for (const x of fixtures.graphs) {
		expect(graph(x.plan as SplitPlan)).toBe(x.output);
		expect(capPlaces(x.plan as SplitPlan)).toEqual(x.places);
	}
});

test("shot tracking and plan merging match reference", () => {
	for (const x of fixtures.build)
		expect(
			build(
				x.diffs,
				x.looks as import("../src/bun/backend/split").Look[],
				1920,
				1080,
				480,
				30,
			),
		).toEqual(x.output);
});
