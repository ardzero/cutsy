import { copyFileSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
import { Creators } from "../creators";
import { Jobs } from "../jobs";
import { Templates } from "../templates";
import type { Store } from "../store";
import type { Job, Options } from "../../../shared/model";

export const activeFor = (store: Store, creatorId: string) =>
	store
		.jobs()
		.find(
			(job) =>
				job.kind === "live" &&
				job.options.creatorId === creatorId &&
				["queued", "running"].includes(job.state),
		);

/** Persist future settings without rewriting any existing clip or its render snapshot. */
export const followCampaign = (store: Store, creatorId: string, regroup?: () => void) => {
	const job = activeFor(store, creatorId);
	const creators = new Creators(store),
		creator = creators.get(creatorId);
	if (!job || !creator) return;
	const options = new Jobs(store, new Templates(store)).options({ creatorId });
	const settings = creators.settingsFor(creatorId, creator.campaign_use);
	store.patchJob(job.id, {
		options,
		checkpoint: {
			...job.checkpoint,
			campaignKey: options.campaignId ?? "",
			liveSettings: settings,
		},
	});
	regroup?.();
	return store.job(job.id);
};

export interface LiveClipSettings {
	options: Options;
	campaignKey: string;
	extras: ReturnType<Creators["clipExtras"]>;
	hashtags: string[];
}
export const captureLiveClipSettings = (
	store: Store,
	job: Job,
	tags: string[],
	clipId?: string,
): LiveClipSettings => {
	const current = store.job(job.id) ?? job;
	const creators = new Creators(store);
	const campaignKey = String(
		current.checkpoint.campaignKey ?? current.options.campaignId ?? "",
	);
	const snapshot: LiveClipSettings = {
		options: structuredClone(current.options),
		campaignKey,
		extras: creators.clipExtras(campaignKey),
		hashtags: creators.withTags(tags, campaignKey),
	};
	if (clipId) pinLogo(store, current.id, clipId, snapshot);
	return snapshot;
};
export const liveClipSettings = (store: Store, clipId: string) =>
	store.get<LiveClipSettings | null>(`internal.liveClipSettings.${clipId}`, null);

export const saveLiveClipSettings = (
	store: Store,
	clipId: string,
	settings: LiveClipSettings,
) => {
	const snapshot = structuredClone(settings);
	const clip = store.clip(clipId);
	if (clip) pinLogo(store, clip.jobId, clipId, snapshot);
	store.set(`internal.liveClipSettings.${clipId}`, snapshot);
	return snapshot;
};

const pinLogo = (
	store: Store,
	jobId: string,
	clipId: string,
	snapshot: LiveClipSettings,
) => {
	if (!snapshot.extras.logo) return;
	const directory = join(store.root, "jobs", jobId, "clips");
	mkdirSync(directory, { recursive: true });
	const path = join(directory, `${clipId}.logo${extname(snapshot.extras.logo.path)}`);
	if (snapshot.extras.logo.path !== path) copyFileSync(snapshot.extras.logo.path, path);
	snapshot.extras.logo.path = path;
};
