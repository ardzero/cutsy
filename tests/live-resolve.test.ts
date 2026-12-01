import { expect, test } from "bun:test";
import fixtures from "./fixtures/live/resolve.json";
import { liveMetadata, resolveLive } from "../src/bun/backend/live/resolve";

test("live metadata matches frozen reference fixtures", () => {
	for (const fixture of fixtures) {
		if (fixture.error) expect(() => liveMetadata(fixture.input)).toThrow(fixture.error);
		else expect(liveMetadata(fixture.input)).toEqual(fixture.expected);
	}
});

test("resolver uses normalized URL, exact format and owned cancellable runner", async () => {
	const abort = new AbortController();
	const result = await resolveLive(
		{ downloaderArgs: () => ["fixture-dlp"] },
		"youtube.com/@example",
		1080,
		abort.signal,
		async (command, options) => {
			expect(command.at(-1)).toBe("https://youtube.com/@example/live");
			expect(command).toContain("b[height<=1080]/bv*[height<=1080]+ba/b");
			expect(options?.signal).toBe(abort.signal);
			expect(options?.timeout).toBe(60000);
			return { stdout: JSON.stringify(fixtures[0]!.input), stderr: "" };
		},
	);
	expect(result).toEqual(fixtures[0]!.expected);
});
