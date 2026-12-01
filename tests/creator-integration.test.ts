import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { Store } from "../src/bun/backend/store";
import { Creators } from "../src/bun/backend/creators";
import { Jobs } from "../src/bun/backend/jobs";
import { Templates } from "../src/bun/backend/templates";
import { CreatorSignals } from "../src/bun/backend/creator-signals";

test("B5 campaign keys inherit rules, persist selection and signal style changes", () => {
	const root = mkdtempSync("/private/tmp/cutsy-integration-");
	const store = new Store(root);
	try {
		const creators = new Creators(store);
		const creator = creators.create({ name: "Fixture" });
		const campaign = creators.addCampaign(
			{ name: "Sponsor", brief: "Use #Sponsor" },
			creator.id,
		).campaign;
		creators.editCampaign(campaign.key, {
			ready: true,
			rules: { min_len: 20, max_len: 40, max_clips: 2 },
			overlay_text: "Fixture sponsor",
		});
		const templates = new Templates(store);
		const options = new Jobs(store, templates).options({ creatorId: creator.id });
		expect(options.minLength).toBe(20);
		expect(options.maxLength).toBe(40);
		expect(options.maxClips).toBe(2);
		expect(options.captionLanguage).toBe("auto");
		expect(options.campaignId).toBe(campaign.key);
		const job = store.createJob("/fixture.mp4", "file", options, "Fixture");
		expect(job.checkpoint.campaignKey).toBe(campaign.key);
		expect(creators.withTags(["sponsor", "Other"], campaign.key)).toEqual([
			"Sponsor",
			"Other",
		]);
		expect(creators.clipExtras(campaign.key).note).toBe("Fixture sponsor");
		templates.setDefault("b-clean");
		expect(
			new CreatorSignals(store).pending().some((c) => c.creatorId === creator.id),
		).toBe(true);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
