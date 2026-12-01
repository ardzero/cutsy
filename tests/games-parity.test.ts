import { expect, test } from "bun:test";
import fixtures from "./fixtures/games-parity.json";
import { detect, gameName, gameTags } from "../src/bun/backend/games";

test("game names and tags match the frozen reference catalog and fallbacks", () => {
	for (const item of fixtures.name_of) expect(gameName(item.input)).toBe(item.output);
	for (const item of fixtures.tags_of) expect(gameTags(item.input)).toEqual(item.output);
});
test("game detection matches alias precedence and whole word boundaries", () => {
	for (const item of fixtures.detect) expect(detect(...item.input)).toEqual(item.output);
});
