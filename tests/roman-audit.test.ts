import { expect, test } from "bun:test";
import { toRoman, needsRoman, drawable } from "../src/bun/backend/brain/roman";
import fixtures from "./fixtures/roman-audit.json";
test("odd script runs match reference transliteration and drawing policy", () => {
	for (const row of fixtures) {
		expect(toRoman(row.text)).toBe(row.roman);
		expect(needsRoman(row.text)).toBe(row.needs);
		expect(drawable(row.text)).toBe(row.drawable);
	}
});
