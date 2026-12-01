import { expect, test } from "bun:test";
import { friendly } from "../src/bun/backend/safe";
test("process errors redact paths and downloader instructions", () => {
	expect(
		friendly(
			"ERROR: [site] abc: Failed /Users/example/private/video.mp4; please report this issue on example.org",
		),
	).toBe("Failed [file]");
	expect(friendly("ERROR: No video formats found")).toContain("picture and sound");
	expect(friendly("x".repeat(700)).length).toBe(600);
});
