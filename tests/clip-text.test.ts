import { test, expect } from "bun:test";
import { cleanHook, cleanDescription } from "../src/shared/clip-text";
import { optionsSchema } from "../src/shared/model";
test("manual clip text preserves campaign links and mentions while removing controls", () => {
	expect(cleanHook("  Visit\nhttps://example.com\t@creator\u200b now ")).toBe(
		"Visit https://example.com @creator now",
	);
	expect(cleanDescription(" @creator\r\nhttps://example.com  \r#campaign\u0001 ")).toBe(
		"@creator\nhttps://example.com\n#campaign",
	);
	expect([...cleanHook("😀".repeat(80))]).toHaveLength(60);
	expect([...cleanDescription("😀".repeat(2001))]).toHaveLength(2000);
	expect(optionsSchema.parse({ hookText: "", descriptionText: "" })).toMatchObject({
		hookText: "",
		descriptionText: "",
	});
});

test("manual text cleanup matches frozen Python outputs", async () => {
	const { default: fixtures } = await import("./fixtures/clip-text.json");
	for (const fixture of fixtures) {
		expect(cleanHook(fixture.input)).toBe(fixture.hook);
		expect(cleanDescription(fixture.input)).toBe(fixture.description);
	}
});
