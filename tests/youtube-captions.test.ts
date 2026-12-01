import { test, expect } from "bun:test";
import fixtures from "./fixtures/youtube-captions.json";
import {
	captionWords,
	selectSpokenTrack,
	selectEnglishTrack,
	captionURL,
	boundedJSON,
} from "../src/bun/backend/media/captions";
test("YouTube JSON3 word timing and track selection match the reference", () => {
	for (const item of fixtures.captions)
		expect(captionWords(item.input)).toEqual(item.output);
	for (const item of fixtures.tracks) {
		expect(selectSpokenTrack(item.metadata)).toEqual(item.spoken);
		expect(selectEnglishTrack(item.metadata)).toBe(item.english);
	}
});
test("subtitle fetching rejects unrelated hosts and oversized responses", async () => {
	for (const url of [
		"http://youtube.com/captions",
		"https://youtube.com.evil.invalid/captions",
		"https://127.0.0.1/captions",
		"https://user:pass@youtube.com/captions",
	])
		expect(() => captionURL(url)).toThrow();
	expect(captionURL("https://www.youtube.com/api/timedtext?fixture=1")).toContain(
		"youtube.com",
	);
	await expect(boundedJSON(new Response("0123456789"), 5)).rejects.toThrow("size limit");
	expect(await boundedJSON(Response.json({ events: [] }))).toEqual({ events: [] });
});
