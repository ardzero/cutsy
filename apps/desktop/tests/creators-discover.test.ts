import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { artworkType } from "../src/bun/backend/artwork";
import {
	parseCampaignDetail,
	parseCampaigns,
	readBrief,
} from "../src/bun/backend/campaigns";
import {
	CreatorRoutes,
	CreatorSignals,
	Creators,
	briefTags,
	tagList,
} from "../src/bun/backend/creators";
import { channelLink, noDate, platformOf, shortCount } from "../src/bun/backend/profiles";
import {
	ProviderCache,
	ProviderRequests,
	providerUrl,
} from "../src/bun/backend/provider-http";
import { Store } from "../src/bun/backend/store";

test("Creators, campaigns, tags, and CreatorSignals lifecycle", () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-creators-"));
	const store = new Store(root);
	try {
		const creators = new Creators(store);
		const created = creators.create({
			name: "Demo Streamer",
			channel: "https://www.twitch.tv/demo/videos",
		});
		expect(created.channel).toBe("https://www.twitch.tv/demo");
		expect(created.channels.twitch).toBe("https://www.twitch.tv/demo");

		const added = creators.addCampaign(
			{ name: "Brand X", brief: "Use #BrandX and #Gaming!", rate: 2.5 },
			created.id,
		);
		expect(added.campaign.hashtags).toEqual(["BrandX", "Gaming"]);
		expect(
			creators.editCampaign(added.campaign.key, { ready: true }).campaign.ready,
		).toBe(true);
		expect(creators.get(created.id)?.campaign_use).toBe(added.campaign.key);

		const signals = new CreatorSignals(store);
		const change = signals.publish(created.id, true);
		expect(signals.pending()).toHaveLength(1);
		signals.acknowledge(change);
		expect(signals.pending()).toHaveLength(0);

		expect(briefTags("Win big #Clutch #123 #clutch")).toEqual(["Clutch"]);
		expect(tagList("one, two, one")).toEqual(["one", "two"]);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("CreatorRoutes follow deduplicates channels and remove guards active work", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-routes-"));
	const store = new Store(root);
	try {
		const creators = new Creators(store);
		const fakeProfiles = {
			refresh: async () => ({}),
			needsRefresh: () => false,
		} as unknown as ConstructorParameters<typeof CreatorRoutes>[2];
		const fakeCampaigns = {} as ConstructorParameters<typeof CreatorRoutes>[3];
		const routes = new CreatorRoutes(
			store,
			creators,
			fakeProfiles,
			fakeCampaigns,
			async () => {},
		);

		const first = await routes.follow(
			"Ace",
			{ twitch: "https://www.twitch.tv/ace" },
			false,
		);
		const second = await routes.follow(
			"Ace",
			{ twitch: "https://www.twitch.tv/ace/" },
			true,
		);
		expect(second.existed).toBe(true);
		expect(second.creator.id).toBe(first.creator.id);
		expect(second.creator.auto_watch).toBe(true);

		const removed = await routes.remove(first.creator.id);
		expect(removed.ok).toBe(true);
		expect(creators.get(first.creator.id)).toBeNull();
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("Profiles helpers, ProviderCache/Requests, campaign HTML parsing, and artwork sniffing", async () => {
	expect(platformOf("https://kick.com/demo")).toBe("Kick");
	expect(channelLink("youtube.com/@demo/streams")).toBe("https://www.youtube.com/@demo");
	expect(shortCount(1_250_000)).toBe("1.3M");
	expect(noDate("Boss fight 2026-12-01 12:30")).toBe("Boss fight");

	expect(providerUrl("https://gql.twitch.tv/gql").hostname).toBe("gql.twitch.tv");
	expect(() => providerUrl("http://127.0.0.1/bad")).toThrow();

	let now = 1000;
	const cache = new ProviderCache(() => now, 10);
	let loads = 0;
	const first = await cache.shared("k", 5000, async () => ++loads);
	const second = await cache.shared("k", 5000, async () => ++loads);
	expect([first, second, loads]).toEqual([1, 1, 1]);
	now += 6000;
	expect(await cache.shared("k", 5000, async () => ++loads)).toBe(2);

	const reqs = new ProviderRequests(() => now);
	reqs.check("search", 2, 1000);
	reqs.check("search", 2, 1000);
	expect(() => reqs.check("search", 2, 1000)).toThrow();

	const id = "11111111-2222-3333-4444-555555555555";
	const listHtml = `<script>self.__next_f.push([1,${JSON.stringify(
		JSON.stringify({
			campaigns: [
				{
					id,
					title: "Clip Challenge",
					brand: "Acme",
					payoutSortRaw: 3.5,
					type: "cpm",
					platforms: ["tiktok", "youtube"],
				},
			],
		}),
	)}])</script>`;
	expect(parseCampaigns(listHtml)[0]?.title).toBe("Clip Challenge");

	const detailHtml = `<script>self.__next_f.push([1,${JSON.stringify(
		JSON.stringify({
			queries: [
				{
					queryKey: ["campaigns", "detail", id],
					state: { data: { name: "Clip Challenge", description: "Tag @acme #win" } },
				},
			],
		}),
	)}])</script>`;
	expect(parseCampaignDetail(detailHtml, id).title).toBe("Clip Challenge");
	expect(readBrief("Mention @acme and #win")).toEqual({ tags: ["win"], names: ["acme"] });

	expect(artworkType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
		"image/png",
	);
	expect(artworkType(new Uint8Array([255, 216, 255, 224]))).toBe("image/jpeg");
});
