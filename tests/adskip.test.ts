import { expect, test } from "bun:test";
import fixtures from "./fixtures/ad-playlists.json";
import { AdPlaylist, isTwitch, parse, startAdRelay } from "../src/bun/backend/adskip";
test("ad ranges, discontinuities and rolling sequence match reference", () => {
	const playlist = new AdPlaylist();
	for (const fixture of fixtures) {
		expect(parse(fixture.text, fixture.base)).toEqual(fixture.parsed);
		expect(playlist.relay(fixture.base, fixture.text)).toBe(fixture.output);
		expect(playlist.relay(fixture.base, fixture.text)).toBe(fixture.output);
	}
	expect(playlist.skipped).toBe(12);
});
test("relay only accepts supported HTTPS hosts and a random capability path", async () => {
	for (const url of [
		"http://video.ttvnw.net/a.m3u8",
		"https://ttvnw.net.evil.org/a.m3u8",
		"https://127.0.0.1/a.m3u8",
	])
		expect(isTwitch(url)).toBe(false);
	const relay = startAdRelay("https://video.ttvnw.net/index.m3u8");
	try {
		expect(new URL(relay.url).hostname).toBe("127.0.0.1");
		expect((await fetch(new URL("/hls.m3u8", relay.url))).status).toBe(404);
	} finally {
		relay.stop();
	}
});

test("authenticated loopback relay serves filtered playlists with mocked upstream", async () => {
	const fixture = fixtures[0]!,
		requests: string[] = [];
	const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
		requests.push(String(url));
		expect(init?.redirect).toBe("error");
		return new Response(fixture.text + "#EXT-X-ENDLIST\n");
	}) as typeof fetch;
	const relay = startAdRelay(fixture.base, undefined, fetcher);
	try {
		const response = await fetch(relay.url);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
		expect(await response.text()).toBe(fixture.output + "#EXT-X-ENDLIST\n");
		expect(requests).toEqual([fixture.base]);
		expect(relay.playlist.skipped).toBe(6);
	} finally {
		relay.stop();
	}
});
