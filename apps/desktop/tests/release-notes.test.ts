import { expect, test } from "bun:test";
import { parseReleaseNotes, releaseNotes } from "../src/bun/backend/release-notes";

test("release notes keep bullets and drop GitHub's author and pull links", () => {
	const body = [
		"## What's Changed",
		"* **Faster clips.** Renders start sooner by @ard in https://github.com/nexzenhq/cutsy/pull/12",
		"- Fix captions drifting after a trim",
		"",
		"**Full Changelog**: https://github.com/nexzenhq/cutsy/compare/v0.1.0...v0.1.1",
	].join("\n");
	expect(parseReleaseNotes(body)).toEqual([
		"**Faster clips.** Renders start sooner",
		"Fix captions drifting after a trim",
	]);
});

test("stable notes read the version tag and cap the list; nightly drops the rolling date", async () => {
	const requested: string[] = [];
	const fetcher = (async (url: string) => {
		requested.push(url);
		const body = Array.from({ length: 8 }, (_, i) => `- Change ${i}`).join("\n");
		return Response.json({ body, published_at: "2026-12-20T10:00:00Z" });
	}) as typeof fetch;
	const stable = await releaseNotes("9.9.1", fetcher);
	expect(stable).toMatchObject({ published: "2026-12-20T10:00:00Z", more: 2 });
	expect(stable.items).toHaveLength(6);
	const nightly = await releaseNotes("9.9.2-nightly.7", fetcher);
	expect(nightly.published).toBe("");
	expect(requested).toEqual([
		"https://api.github.com/repos/nexzenhq/cutsy/releases/tags/v9.9.1",
		"https://api.github.com/repos/nexzenhq/cutsy/releases/tags/nightly",
	]);
});
