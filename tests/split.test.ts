import { expect, test } from "bun:test";
import fixtures from "./fixtures/split.json";
import {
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
