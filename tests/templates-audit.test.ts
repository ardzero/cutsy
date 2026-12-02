import { expect, test } from "bun:test";
import { cleanTemplateName } from "../src/shared/templates";
test("style names preserve the reference forty Unicode character limit", () => {
	expect(cleanTemplateName("😀".repeat(41))).toBe("😀".repeat(40));
	expect(cleanTemplateName(" <a>\n{b} ")).toBe("a b");
});
