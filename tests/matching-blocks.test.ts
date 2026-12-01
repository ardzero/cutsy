import { expect, test } from "bun:test";
import fixtures from "./fixtures/matching-blocks.json";
import { matchingBlocks } from "../src/bun/backend/brain/alignment";
test("long repetitive passages use Python's popular-token anchor policy", () => {
	for (const fixture of fixtures)
		expect(matchingBlocks(fixture.left, fixture.right)).toEqual(fixture.blocks);
});
