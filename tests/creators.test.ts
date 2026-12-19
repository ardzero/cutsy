import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Creators, tagList, briefTags, cleanCampaign } from "../src/bun/backend/creators";
const fixture = (run: (c: Creators, s: Store) => void) => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-creators-"));
	const store = new Store(root);
	try {
		run(new Creators(store), store);
	} finally {
		store.db.close();
		rmSync(root, { recursive: true, force: true });
	}
};
test("creator channels normalize and recording channel follows removal", () =>
	fixture((c) => {
		const creator = c.create({ name: "Example", channel: "kick.com/example/videos" });
		expect(creator.channel).toBe("https://kick.com/example");
		const changed = c.update(creator.id, {
			channels: { twitch: "twitch.tv/example/about" },
		});
		expect(changed.channel).toBe("https://www.twitch.tv/example");
		expect(c.create({ name: "Example" }).id).toBe("example-2");
		expect(() => c.update(creator.id, { min_len: 100, max_len: 30 })).toThrow();
		expect(c.get(creator.id)?.min_len).toBe(15);
	}));
test("campaign setup, inheritance, hashtags and assignment removal", () =>
	fixture((c) => {
		const creator = c.create({ name: "A" });
		const added = c.addCampaign(
			{ name: "Campaign", brief: "Use #Sponsor and #AD" },
			creator.id,
		);
		const key = added.campaign.key;
		expect(c.get(creator.id)?.campaign_use).toBe("");
		c.editCampaign(key, { ready: true, rules: { min_len: 20, max_len: 40 } });
		expect(c.get(creator.id)?.campaign_use).toBe(key);
		expect(c.settingsFor(creator.id, key).min_len).toBe(20);
		expect(c.withTags(["ad", "Fun"], key)).toEqual(["Sponsor", "AD", "Fun"]);
		c.dropCampaign(key, creator.id);
		expect(c.campaign(key)).toBeDefined();
		expect(c.get(creator.id)?.campaign_use).toBe("");
		c.dropCampaign(key);
		expect(c.campaign(key)).toBeUndefined();
	}));
test("legacy creator migration imports campaign once and survives restart", () =>
	fixture((c, s) => {
		s.saveEntity({
			id: "legacy",
			kind: "creator",
			name: "Legacy",
			updatedAt: 1,
			data: {
				channel: "kick.com/legacy/videos",
				campaign_name: "Old",
				campaign_tags: "#Sponsor",
				style: "clean",
				layout: "crop",
			},
		});
		c.migrate();
		const creator = c.get("legacy")!;
		expect(creator.campaign_keys).toEqual(["first001"]);
		expect(creator.template).toBeTruthy();
		new Creators(s);
		expect(c.library()).toHaveLength(1);
		expect(c.get("legacy")?.channel).toBe("https://kick.com/legacy");
	}));
test("campaign sanitation and log bound", () =>
	fixture((c) => {
		expect(tagList("#AD #ad Fun")).toEqual(["AD", "Fun"]);
		expect(briefTags("#1 &#39; #Sponsor https://x/#bad")).toEqual(["Sponsor"]);
		expect(
			cleanCampaign({ name: "C", autopost: { on: true, accounts: [], cap: 999 } })
				.autopost,
		).toEqual({ on: false, accounts: [], min_score: 70, gap_min: 300, cap: 50 });
		const creator = c.create({ name: "Log" });
		c.log(creator.id, "entry");
		expect(c.readLog(creator.id, 1)[0]?.msg).toBe("entry");
	}));
test("logo content validation rejects corrupt content before replacement", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-logo-")),
		store = new Store(root);
	try {
		const { Artwork } = await import("../src/bun/backend/artwork");
		const tools = {
			path: () => "fixture",
		} as unknown as import("../src/bun/backend/tools").Tools;
		const artwork = new Artwork(tools, async () => {
			throw Error("Corrupt media");
		});
		const creators = new Creators(store, tools, artwork),
			{ campaign } = creators.addCampaign({ name: "Logo" });
		await expect(
			creators.setLogo(campaign.key, Buffer.from("<svg/>").toString("base64")),
		).rejects.toThrow("content");
		await expect(
			creators.setLogo(
				campaign.key,
				Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
			),
		).rejects.toThrow("Corrupt media");
		expect(creators.logoPath(campaign.key)).toBeNull();
		await creators.setLogo(campaign.key, null);
		expect(creators.logoPath(campaign.key)).toBeNull();
	} finally {
		store.db.close();
		rmSync(root, { recursive: true, force: true });
	}
});
test("creator cleaning matches external reference edge fixtures", async () => {
	const fixtures = (await import("./fixtures/creator-clean.json")).default;
	fixture((c) => {
		const creator = c.create({ name: "Differential" });
		for (const row of fixtures) {
			if (row.error) {
				expect(() => c.update(creator.id, row.input)).toThrow();
				continue;
			}
			const result = c.update(creator.id, row.input);
			for (const [key, value] of Object.entries(row.output || {}))
				expect(result[key]).toEqual(value);
		}
	});
});
