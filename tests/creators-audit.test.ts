import { expect, test } from "bun:test";
import { cleanHook, cleanDescription, tagList } from "../src/bun/backend/creators";
test("creator text limits count Unicode code points like the reference", () => {
	expect(cleanHook("😀".repeat(61))).toBe("😀".repeat(60));
	expect(cleanDescription("😀".repeat(2001))).toBe("😀".repeat(2000));
	expect(tagList("𐐀".repeat(31))).toEqual(["𐐀".repeat(30)]);
});
