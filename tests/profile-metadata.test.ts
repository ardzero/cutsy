import { expect, test } from "bun:test";
import { ProfileMetadata } from "../src/bun/backend/profile-metadata";
import type { Tools } from "../src/bun/backend/tools";
test("Tools metadata uses bounded skip-download proxy adapter and closes it", async () => {
	let command: string[] = [],
		closed = 0;
	const adapter = new ProfileMetadata(
		{ path: () => "/fixture/yt-dlp" } as unknown as Tools,
		async (args, options) => {
			command = args;
			expect(options?.timeout).toBe(30000);
			return { stdout: JSON.stringify({ title: "Fixture" }), stderr: "" };
		},
		async () => ({
			url: "http://fixture-proxy",
			stop: () => {
				closed++;
			},
		}),
	);
	expect(await adapter.read("https://www.youtube.com/@example/live")).toEqual({
		title: "Fixture",
	});
	expect(command).toContain("--skip-download");
	expect(command).toContain("--no-playlist");
	expect(command).toContain("http://fixture-proxy");
	expect(closed).toBe(1);
	await adapter.read("https://kick.com/example/videos", true);
	expect(command).toContain("--flat-playlist");
	expect(command).toContain("30");
	await expect(adapter.read("https://127.0.0.1/private")).rejects.toThrow();
});
