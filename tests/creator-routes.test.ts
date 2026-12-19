import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Creators } from "../src/bun/backend/creators";
import { Profiles } from "../src/bun/backend/profiles";
import { Campaigns } from "../src/bun/backend/campaigns";
import { CreatorRoutes } from "../src/bun/backend/creator-routes";
import { optionsSchema } from "../src/shared/model";
const fixture = async (run: (routes: CreatorRoutes, s: Store) => Promise<void>) => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-creator-routes-")),
		s = new Store(root);
	try {
		const profiles = new Profiles();
		profiles.refresh = async () => ({});
		const campaigns = new Campaigns();
		campaigns.forCreator = async (id) => ({
			id,
			name: "Listed",
			brief: "Use #Sponsor",
			url: `https://contentrewards.com/c/campaigns/${id}`,
			rate: 2,
			thumb: "",
		});
		const routes = new CreatorRoutes(
			s,
			new Creators(s),
			profiles,
			campaigns,
			async (id) => {
				s.db.query("DELETE FROM clips WHERE job_id=?").run(id);
				s.db.query("DELETE FROM jobs WHERE id=?").run(id);
			},
		);
		await run(routes, s);
	} finally {
		s.db.close();
		rmSync(root, { recursive: true, force: true });
	}
};
test("follow normalizes deduplicates and records live-check intent without starting jobs", () =>
	fixture(async (r, s) => {
		const first = await r.follow(
			"Example",
			{ twitch: "twitch.tv/example/videos" },
			false,
		);
		expect(first.existed).toBe(false);
		expect(first.creator.auto_watch).toBe(false);
		const second = await r.follow("Example", { twitch: "https://www.twitch.tv/example" });
		expect(second.existed).toBe(true);
		expect(second.creator.auto_watch).toBe(true);
		expect(s.jobs()).toEqual([]);
		expect(r.changes.pending()[0]?.checkLive).toBe(true);
		const old = r.changes.pending()[0]!;
		r.changes.publish(old.creatorId);
		r.changes.acknowledge(old);
		expect(r.changes.pending()).toHaveLength(1);
		r.changes.acknowledge(r.changes.pending()[0]!);
		expect(r.changes.pending()).toEqual([]);
	}));
test("listed campaign add resolves public details and exposes library usage", () =>
	fixture(async (r) => {
		const creator = r.creators.create({ name: "Campaign" });
		const result = (await r.handle({
			action: "addCampaign",
			id: creator.id,
			data: { id: "12345678-1234-1234-1234-123456789abc" },
		})) as {
			campaign: { name: string; key: string };
			tags: string[];
			campaigns: unknown[];
		};
		expect(result.campaign.name).toBe("Listed");
		expect(result.tags).toEqual(["Sponsor"]);
		expect(result.campaigns).toHaveLength(1);
		expect(r.usage()[result.campaign.key]?.streamers[0]?.id).toBe(creator.id);
		expect(r.creators.readLog(creator.id, 1)[0]?.msg).toContain("Campaign added");
	}));
test("creator deletion blocks active work and preserves videos when asked", () =>
	fixture(async (r, s) => {
		const c = r.creators.create({ name: "Delete" }),
			job = s.createJob(
				"fixture",
				"file",
				optionsSchema.parse({ creatorId: c.id }),
				"Fixture",
			);
		await expect(r.remove(c.id, true)).rejects.toThrow("active");
		job.state = "succeeded";
		s.saveJob(job);
		expect(await r.remove(c.id, true)).toEqual({ ok: true, videos: 1, kept: true });
		expect(s.job(job.id)?.options.creatorId).toBeNull();
		expect(r.creators.get(c.id)).toBeNull();
		expect(r.changes.pending()[0]?.deleted).toBe(true);
	}));
test("dropping a library campaign signals creators after assignments are removed", () =>
	fixture(async (r) => {
		const creator = r.creators.create({ name: "Assigned" });
		const { campaign } = r.creators.addCampaign({ name: "Sponsor" }, creator.id);
		await r.handle({ action: "dropCampaign", key: campaign.key });
		expect(r.creators.get(creator.id)?.campaign_keys).toEqual([]);
		expect(r.changes.pending().map((change) => change.creatorId)).toContain(creator.id);
	}));
