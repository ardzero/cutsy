import { expect, test } from "bun:test";
import { Discover, picture } from "../src/bun/backend/discover";
import { Profiles } from "../src/bun/backend/profiles";
import { ProviderHTTP } from "../src/bun/backend/provider-http";
const user = {
	login: "example",
	displayName: "Example",
	followers: { totalCount: 1000 },
	profileImageURL: "https://static-cdn.jtvnw.net/avatar.png",
};
const node = {
	broadcaster: user,
	viewersCount: 50,
	title: " Game ",
	game: { displayName: "Chess" },
	language: "EN",
	contentClassificationLabels: [],
};
const create = (reply: (q: string, v: Record<string, unknown>) => unknown) =>
	new Discover(
		new Profiles(
			new ProviderHTTP(
				((url, init) => {
					if (String(url).includes("kick.com"))
						return Promise.resolve(Response.json({ followers_count: "0" }));
					if (!init?.body) return Promise.resolve(new Response(""));
					const { query, variables } = JSON.parse(String(init.body));
					return Promise.resolve(Response.json({ data: reply(query, variables) }));
				}) as typeof fetch,
				async () => ["8.8.8.8"],
			),
		),
	);
test("live list filters non-games and caches full rows independently of count", async () => {
	let calls = 0;
	const discover = create(() => {
		calls++;
		return {
			streams: {
				edges: [{ node }, { node: { ...node, game: { displayName: "Just Chatting" } } }],
			},
		};
	});
	const rows = await discover.topLive();
	expect(rows).toHaveLength(1);
	expect(rows[0]?.title).toBe("Game");
	expect(rows[0]?.lang).toBe("en");
	await discover.topLive("en", "gaming", 1);
	expect(calls).toBe(1);
	discover.cache.put("top:en:gaming", [], 120_001);
	expect(await discover.topLive()).toHaveLength(1);
	expect(calls).toBe(2);
});
test("game lists sort and deduplicate cross-category appearances", async () => {
	const discover = create(() => ({
		game: { streams: { edges: [{ node }, { node: { ...node, viewersCount: 100 } }] } },
	}));
	const rows = await discover.gameLive();
	expect(rows).toHaveLength(1);
	expect(rows[0]?.viewers).toBe(100);
});
test("famous survives provider failures and preserves channel membership", async () => {
	const discover = create(() => ({}));
	const rows = await discover.famous();
	expect(rows).toHaveLength(38);
	const speed = rows.find((r) => r.name === "IShowSpeed");
	expect(speed?.channels.youtube).toBe("https://www.youtube.com/@IShowSpeed");
	expect(speed?.live).toBeNull();
});
test("search removes empty accounts and returns matching Twitch channel", async () => {
	const discover = create((q) =>
		q.includes("searchFor")
			? {
					searchFor: {
						users: { items: [user, { login: "empty", followers: { totalCount: 2 } }] },
					},
				}
			: {},
	);
	const rows = await discover.search("example");
	expect(rows).toHaveLength(1);
	expect(rows[0]?.channels.twitch).toBe("https://www.twitch.tv/example");
	expect(await discover.search("!a")).toEqual([]);
});
test("picture addresses reject foreign hosts", () => {
	expect(picture("https://evil.com/avatar.png")).toBe("");
	expect(picture(user.profileImageURL)).toContain("/api/discover/img?u=");
});
test("image sizes have separate cache entries and use content transformer", async () => {
	const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
	let calls = 0;
	const widths: number[] = [];
	const profiles = new Profiles(
		new ProviderHTTP(
			(() => {
				calls++;
				return Promise.resolve(new Response(png));
			}) as typeof fetch,
			async () => ["8.8.8.8"],
		),
	);
	const discover = new Discover(profiles, async (source, width) => {
		widths.push(width);
		expect(source.data).toBe(png.toString("base64"));
		return { type: "image/webp", data: String(width) };
	});
	expect((await discover.image(user.profileImageURL, 160))?.data).toBe("160");
	expect((await discover.image(user.profileImageURL, 640))?.data).toBe("640");
	await discover.image(user.profileImageURL, 160);
	expect(widths).toEqual([160, 640]);
	expect(calls).toBe(2);
});
test("channel link search uses channel handle rather than URL punctuation", async () => {
	let query = "";
	const discover = create((q, v) => {
		if (q.includes("searchFor")) {
			query = String(v.s);
			return { searchFor: { users: { items: [user] } } };
		}
		return {};
	});
	const rows = await discover.search("https://www.twitch.tv/example/videos");
	expect(query).toBe("example");
	expect(rows[0]?.channels.twitch).toBe("https://www.twitch.tv/example");
});
test("YouTube lookup preserves textual subscriber counts", async () => {
	const discover = create(() => ({}));
	discover.profiles.fetch = async () => ({
		platform: "YouTube",
		name: "Channel",
		followers: "1.2M subscribers",
		pic: null,
	});
	discover.profiles.liveShared = async () => ({
		live: false,
		viewers: null,
		title: "",
		started: null,
		embed: "",
	});
	expect((await discover.youtube("@example")).followers_text).toBe("1.2M subscribers");
	expect(
		(await discover.search("https://www.youtube.com/@example"))[0]?.followers_text,
	).toBe("1.2M subscribers");
});
