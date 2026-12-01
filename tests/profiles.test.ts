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
test("failed live refresh keeps old answer for exactly 45 seconds", async () => {
	let now = 0,
		calls = 0,
		fail = false;
	const profiles = new Profiles(
		http(() => {
			calls++;
			if (fail) throw Error("offline");
			return Response.json({ livestream: { session_title: "Old", viewer_count: 1 } });
		}),
		undefined,
		() => now,
	);
	expect((await profiles.liveShared("kick.com/example")).live).toBe(true);
	now = 75001;
	fail = true;
	expect((await profiles.liveShared("kick.com/example")).title).toBe("Old");
	const failedCalls = calls;
	now += 44999;
	await profiles.liveShared("kick.com/example");
	expect(calls).toBe(failedCalls);
	now += 1;
	await profiles.liveShared("kick.com/example");
	expect(calls).toBe(failedCalls + 1);
});
test("first live failure is offline, coalesced and retried after 45 seconds", async () => {
	let now = 0,
		calls = 0;
	const profiles = new Profiles(
		http(() => {
			calls++;
			throw Error("down");
		}),
		undefined,
		() => now,
	);
	const results = await Promise.all([
		profiles.liveShared("kick.com/example"),
		profiles.liveShared("kick.com/example"),
	]);
	expect(results[0]?.live).toBe(false);
	expect(calls).toBe(1);
	now = 45000;
	await profiles.liveShared("kick.com/example");
	expect(calls).toBe(2);
});
test("metadata adapter supplies YouTube watch details and bounded VOD rows", async () => {
	const profiles = new Profiles(
		http(() => new Response('"isLiveNow":true')),
		async () => ({
			id: "abcdefghijk",
			title: "Hello (live) 2026-12-01 12:00",
			concurrent_view_count: 5,
			release_timestamp: 10,
		}),
		Date.now,
		async () => ({ entries: [{ id: "abcdefghijk", title: "VOD", duration: 30 }] }),
	);
	expect(await profiles.liveNow("youtube.com/@example")).toEqual({
		live: true,
		title: "Hello",
		embed: "abcdefghijk",
		viewers: 5,
		started: 10,
	});
	expect(await profiles.videos("youtube.com/@example")).toEqual([
		{
			id: "abcdefghijk",
			title: "VOD",
			url: "https://www.youtube.com/watch?v=abcdefghijk",
			duration: 30,
			timestamp: null,
			live: false,
			viewers: null,
		},
	]);
});
test("periodic profile refresh stops with the application", async () => {
	const { Store } = await import("../src/bun/backend/store");
	const { mkdtempSync, rmSync } = await import("node:fs");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const root = mkdtempSync(join(tmpdir(), "cutsy-profile-runner-")),
		store = new Store(root);
	const profiles = new Profiles(
		http(() => Response.json({ user: { username: "Example" } })),
	);
	let refreshes = 0;
	profiles.refresh = async () => {
		refreshes++;
		return {};
	};
	store.saveEntity({
		id: "example",
		kind: "creator",
		name: "Example",
		data: { channels: { kick: "https://kick.com/example" } },
		updatedAt: 0,
	});
	try {
		profiles.start(store, 5);
		await Bun.sleep(15);
		profiles.stop();
		const stopped = refreshes;
		await Bun.sleep(15);
		expect(stopped).toBeGreaterThan(0);
		expect(refreshes).toBe(stopped);
	} finally {
		profiles.stop();
		store.db.close();
		rmSync(root, { recursive: true, force: true });
	}
});
