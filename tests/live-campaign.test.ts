import { test, expect } from "bun:test";
import {
	mkdtempSync,
	rmSync,
	mkdirSync,
	writeFileSync,
	readFileSync,
	unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { WatchRuntime } from "../src/bun/backend/live/watch-runtime";
import {
	captureLiveClipSettings,
	saveLiveClipSettings,
	liveClipSettings,
	followCampaign,
} from "../src/bun/backend/live/settings";
import { renderClip } from "../src/bun/backend/pipeline/render";
import { optionsSchema, pickSchema, type Clip } from "../src/shared/model";
import type { Tools } from "../src/bun/backend/tools";
import type { ClipStageContext } from "../src/bun/backend/pipeline/clip-context";
import { verificationLiveSource } from "../src/bun/backend/live/verification";

test("a creator campaign signal changes the running job and only later clip tags and logo", async () => {
	const root = mkdtempSync("/private/tmp/cutsy-live-campaign-"),
		store = new Store(root);
	try {
		const runtime = new WatchRuntime(store, {} as Tools);
		const creator = runtime.creators.create({ name: "Fixture" });
		const job = store.createJob(
			"https://www.twitch.tv/fixture",
			"live",
			optionsSchema.parse({ creatorId: creator.id }),
			"Fixture",
		);
		store.patchJob(job.id, { state: "running" });
		const makeClip = (id: string): Clip => ({
			...pickSchema.parse({
				start: 0,
				end: 15,
				score: 90,
				category: "other",
				hook: "",
				title: id,
				description: "",
				hashtags: [],
				highlight_words: [],
				reason: "fixture",
			}),
			id,
			jobId: job.id,
			style: job.options.style,
			words: [],
			state: "queued",
			revision: 1,
			renderedRevision: 0,
			error: null,
			file: null,
		});
		const first = makeClip("before");
		store.saveClip(first);
		saveLiveClipSettings(store, first.id, captureLiveClipSettings(store, job, []));
		const campaign = runtime.creators.addCampaign(
			{ name: "New sponsor", brief: "Use #NewSponsor" },
			creator.id,
		).campaign;
		runtime.creators.editCampaign(campaign.key, {
			ready: true,
			rules: { min_len: 20, max_len: 40 },
		});
		mkdirSync(join(root, "campaigns"), { recursive: true });
		const logo = join(root, "campaigns", "logo-fixture.png");
		writeFileSync(logo, "fixture logo");
		const entity = store.entities("campaign").find((e) => e.data.key === campaign.key)!;
		store.saveEntity({ ...entity, data: { ...entity.data, logo: "logo-fixture.png" } });
		runtime.signals.publish(creator.id);
		await runtime.tick(new AbortController().signal);
		expect(store.job(job.id)!.options.campaignId).toBe(campaign.key);
		expect(store.job(job.id)!.options.minLength).toBe(20);
		expect(store.job(job.id)!.checkpoint.liveSettings).toMatchObject({ min_len: 20 });
		let regrouped = false;
		followCampaign(store, creator.id, () => {
			regrouped = true;
		});
		expect(regrouped).toBe(true);
		const second = makeClip("after"),
			settings = captureLiveClipSettings(store, job, []);
		second.hashtags = settings.hashtags;
		store.saveClip(second);
		saveLiveClipSettings(store, second.id, settings);
		expect(store.clip(first.id)!.hashtags).toEqual([]);
		expect(second.hashtags).toContain("NewSponsor");
		expect(liveClipSettings(store, first.id)!.extras.logo).toBeUndefined();
		const pinned = liveClipSettings(store, second.id)!.extras.logo!.path;
		expect(readFileSync(pinned, "utf8")).toBe("fixture logo");
		unlinkSync(logo);
		const rendered: unknown[] = [];
		const stage = {
			store,
			renderer: {
				render: async (...args: unknown[]) => {
					rendered.push(args[5]);
					return "/missing-fixture.mp4";
				},
			},
		} as unknown as ClipStageContext;
		await renderClip(
			stage,
			"fixture",
			first,
			root,
			new AbortController().signal,
			() => {},
		);
		await renderClip(
			stage,
			"fixture",
			second,
			root,
			new AbortController().signal,
			() => {},
		);
		expect(rendered[0]).toEqual({});
		expect(rendered[1]).toMatchObject({ logo: { path: pinned } });
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("fixture channel mapping requires every verifier marker and a loopback HLS source", () => {
	mkdirSync("/private/tmp/cutsy-ui-review", { recursive: true });
	const root = mkdtempSync("/private/tmp/cutsy-ui-review/run-guard-"),
		store = new Store(root + "/data");
	const priorDirectory = process.env.CUTSY_VERIFY_UI_DIRECTORY,
		priorReport = process.env.CUTSY_VERIFY_REPORT_URL;
	try {
		const channel = "https://www.twitch.tv/fixture";
		store.set("internal.verificationLiveSource", "http://127.0.0.1:1234/live.m3u8");
		store.set("internal.verificationLiveChannel", channel);
		delete process.env.CUTSY_VERIFY_UI_DIRECTORY;
		delete process.env.CUTSY_VERIFY_REPORT_URL;
		expect(verificationLiveSource(store, channel)).toBeNull();
		process.env.CUTSY_VERIFY_UI_DIRECTORY = root;
		expect(verificationLiveSource(store, channel)).toBeNull();
		process.env.CUTSY_VERIFY_REPORT_URL = "http://127.0.0.1:1235";
		expect(verificationLiveSource(store, channel)).toBe(
			"http://127.0.0.1:1234/live.m3u8",
		);
		expect(verificationLiveSource(store, "https://www.twitch.tv/other")).toBeNull();
		store.set("internal.verificationLiveSource", "https://external.test/live.m3u8");
		expect(verificationLiveSource(store, channel)).toBeNull();
	} finally {
		if (priorDirectory === undefined) delete process.env.CUTSY_VERIFY_UI_DIRECTORY;
		else process.env.CUTSY_VERIFY_UI_DIRECTORY = priorDirectory;
		if (priorReport === undefined) delete process.env.CUTSY_VERIFY_REPORT_URL;
		else process.env.CUTSY_VERIFY_REPORT_URL = priorReport;
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
