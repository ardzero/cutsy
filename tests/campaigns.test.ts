import { expect, test } from "bun:test";
import fixture from "./fixtures/campaigns.json";
import {
	Campaigns,
	parseCampaigns,
	parseCampaignDetail,
	readBrief,
} from "../src/bun/backend/campaigns";
import { Discover } from "../src/bun/backend/discover";
import { Profiles } from "../src/bun/backend/profiles";
import { ProviderHTTP } from "../src/bun/backend/provider-http";
test("campaign list and detail differential JSON", () => {
	expect(parseCampaigns(fixture.html)).toEqual(fixture.rows);
	expect(parseCampaignDetail(fixture.html, fixture.id)).toEqual(fixture.detail);
	expect(parseCampaigns("bad payload")).toEqual([]);
});
test("brief tags and mentions exclude URLs and duplicates", () => {
	expect(
		readBrief("Use #Sponsor #sponsor @Brand @brand. https://x/@No /#wrong &#39; #12"),
	).toEqual({ tags: ["Sponsor"], names: ["Brand"] });
});
test("campaign cache serves stale rows through provider outage", async () => {
	let now = 0,
		calls = 0,
		fail = false;
	const http = new ProviderHTTP(
		(() => {
			calls++;
			if (fail) throw Error("offline");
			return Promise.resolve(new Response(fixture.html));
		}) as typeof fetch,
		async () => ["8.8.8.8"],
	);
	const campaigns = new Campaigns(new Discover(new Profiles(http, undefined, () => now)));
	expect(await campaigns.listing()).toEqual(fixture.rows);
	expect((await campaigns.forCreator(fixture.id)).rate).toBe(2.55);
	now = 1800_001;
	fail = true;
	expect(await campaigns.listing()).toEqual(fixture.rows);
	await Promise.resolve();
	expect(calls).toBeGreaterThan(1);
	await expect(campaigns.detail("../private")).rejects.toThrow();
});
test("removed campaign detail returns not-found rather than stale data", async () => {
	let now = 0,
		removed = false;
	const http = new ProviderHTTP(
		(() =>
			Promise.resolve(
				new Response(removed ? "" : fixture.html, { status: removed ? 404 : 200 }),
			)) as typeof fetch,
		async () => ["8.8.8.8"],
	);
	const campaigns = new Campaigns(new Discover(new Profiles(http, undefined, () => now)));
	expect((await campaigns.detail(fixture.id)).title).toBe("Campaign");
	now = 1800001;
	removed = true;
	await campaigns.detail(fixture.id);
	await Bun.sleep(1);
	await expect(campaigns.detail(fixture.id)).rejects.toThrow("not found");
});
