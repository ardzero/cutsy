import { expect, test } from "bun:test";
import fixtures from "./fixtures/profiles.json";
import {
	channelLink,
	shortCount,
	noDate,
	platformOf,
	Profiles,
} from "../src/bun/backend/profiles";
import { ProviderHTTP, publicAddress } from "../src/bun/backend/provider-http";
import { ProviderCache } from "../src/bun/backend/provider-cache";
const http = (handler: (url: string, init?: RequestInit) => Response) =>
	new ProviderHTTP(
		((url, init) => Promise.resolve(handler(String(url), init))) as typeof fetch,
		async () => ["8.8.8.8"],
	);
test("channel/count/title differential fixtures", () => {
	for (const [input, output] of fixtures.links) expect(channelLink(input!)).toBe(output!);
	for (const [input, output] of fixtures.counts)
		expect(shortCount(Number(input))).toBe(output as string);
	for (const [input, output] of fixtures.titles) expect(noDate(input!)).toBe(output!);
	expect(platformOf("https://twitch.tv.evil.com/ninja")).toBe("");
});
test("recorded-shape Twitch profile and shared live query", async () => {
	let calls = 0;
	const profiles = new Profiles(
		http((_url, init) => {
			calls++;
			const query = JSON.parse(String(init?.body)).query;
			return Response.json({
				data: {
					user: query.includes("displayName")
						? { displayName: "Ninja", followers: { totalCount: 1500 } }
						: {
								login: "Ninja",
								stream: {
									type: "live",
									title: "Hello",
									viewersCount: 42,
									createdAt: "2026-12-01T12:00:00Z",
								},
							},
				},
			});
		}),
	);
	expect(await profiles.fetch("twitch.tv/ninja/videos")).toEqual({
		platform: "Twitch",
		name: "Ninja",
		followers: "1.5K followers",
		pic: null,
	});
	const [first, second] = await Promise.all([
		profiles.liveShared("twitch.tv/ninja"),
		profiles.liveShared("https://www.twitch.tv/ninja/"),
	]);
	expect(first).toEqual(second);
	expect(first.live).toBe(true);
	expect(first.embed).toBe("ninja");
	expect(calls).toBe(2);
});
test("recorded-shape Kick and YouTube watch data", async () => {
	const profiles = new Profiles(
		http((url) =>
			url.includes("kick.com")
				? Response.json({
						user: { username: "Example" },
						followers_count: "2000",
						livestream: {
							viewer_count: 10,
							session_title: "Game",
							start_time: "2026-12-01 12:00:00",
						},
					})
				: new Response(
						'<meta property="og:title" content="Hello &amp; friends"><link rel="canonical" href="https://www.youtube.com/watch?v=abcdefghijk">"isLiveNow":true',
					),
		),
	);
	expect((await profiles.fetch("kick.com/example")).followers).toBe("2K followers");
	expect((await profiles.liveNow("kick.com/example")).started).toBe(1796126400);
	expect((await profiles.liveNow("youtube.com/@example")).embed).toBe("abcdefghijk");
});
test("provider boundaries reject redirects, private DNS, huge bodies and fake images", async () => {
	expect(publicAddress("127.0.0.1")).toBe(false);
	expect(publicAddress("::ffff:127.0.0.1")).toBe(false);
	await expect(
		http(() => Response.redirect("https://evil.com", 302)).text("https://kick.com/test"),
	).rejects.toThrow();
	const privateHTTP = new ProviderHTTP(fetch, async () => ["10.0.0.1"]);
	await expect(privateHTTP.text("https://kick.com/test")).rejects.toThrow("Private");
	await expect(
		http(() => new Response("12345")).get("https://kick.com/test", {}, 4),
	).rejects.toThrow("large");
	await expect(
		http(
			() => new Response("<svg></svg>", { headers: { "content-type": "image/png" } }),
		).image("https://files.kick.com/avatar.png"),
	).rejects.toThrow("content");
});
test("cache coalesces, clones results and retains stale answer on error", async () => {
	let now = 0,
		calls = 0;
	const cache = new ProviderCache(() => now);
	const load = async () => {
		calls++;
		return { value: 1 };
	};
	const [one] = await Promise.all([
		cache.shared("x", 10, load),
		cache.shared("x", 10, load),
	]);
	one!.value = 9;
	expect(calls).toBe(1);
	now = 20;
	expect(
		await cache.shared("x", 10, async () => {
			throw Error("down");
		}),
	).toEqual({ value: 1 });
});
