import { z } from "zod";
import type { ChannelProfile } from "./profiles";

export type CreatorRecord = Record<string, unknown> & {
	id: string;
	name: string;
	channels: Record<string, string>;
	channel: string;
	campaign_keys: string[];
	campaign_use: string;
};
export type CreatorRow = CreatorRecord & {
	live_job: string | null;
	log?: { t: number; msg: string }[];
	profile?: ChannelProfile;
	profiles?: Record<string, ChannelProfile>;
	auto_watch?: boolean;
	lang?: string;
};
export type CampaignRecord = Record<string, unknown> & {
	key: string;
	name: string;
	hashtags: string[];
	ready: boolean;
	rules: Record<string, unknown>;
};
export type CampaignUsage = {
	streamers: { id: string; name: string; use: boolean }[];
	videos: number;
	clips: number;
	posted: number;
	planned: number;
};
export type CampaignLibrary = {
	campaigns: CampaignRecord[];
	usage: Record<string, CampaignUsage>;
};
const id = z.string().min(1).max(100),
	data = z.record(z.string(), z.unknown());
export const creatorRequestSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("list") }),
	z.object({
		action: z.literal("follow"),
		name: z.string().max(300),
		channels: z.record(z.string(), z.string().max(300)),
		record: z.boolean().default(true),
		liveOn: z.string().max(20).default(""),
	}),
	z.object({ action: z.literal("delete"), id, keepVideos: z.boolean().default(false) }),
	z.object({ action: z.literal("brandLogo"), key: id }),
	z.object({ action: z.literal("cameraFrame"), id }),
	z.object({ action: z.literal("cameraFind"), id }),
	z.object({ action: z.literal("logoFile"), key: id }),
	z.object({ action: z.literal("get"), id }),
	z.object({ action: z.literal("create"), data }),
	z.object({ action: z.literal("update"), id, data }),
	z.object({ action: z.literal("settings"), id, key: z.string().max(8).default("") }),
	z.object({
		action: z.literal("log"),
		id,
		count: z.number().int().min(1).max(500).default(40),
	}),
	z.object({ action: z.literal("library") }),
	z.object({
		action: z.literal("logo"),
		key: id,
		data: z.string().max(34952536).nullable(),
	}),
	z.object({ action: z.literal("addCampaign"), id: id.optional(), data }),
	z.object({ action: z.literal("editCampaign"), key: id, data }),
	z.object({ action: z.literal("dropCampaign"), id: id.optional(), key: id }),
]);
export type CreatorRequest = z.input<typeof creatorRequestSchema>;
export type CreatorResultMap = {
	list: CreatorRow[];
	follow: {
		creator: CreatorRow;
		existed: boolean;
		recording: boolean;
		waiting_for: string;
	};
	delete: { ok: boolean; videos: number; kept: boolean };
	brandLogo: CampaignRecord;
	cameraFrame: { type: string; data: string };
	cameraFind: { creator: CreatorRecord; found: boolean };
	logoFile: { type: string; data: string };
	get: CreatorRecord | null;
	create: CreatorRecord;
	update: CreatorRecord;
	settings: Record<string, unknown>;
	log: { entries: { t: number; msg: string }[] };
	library: CampaignLibrary;
	logo: CampaignRecord;
	addCampaign: {
		creator: CreatorRecord | null;
		campaign: CampaignRecord;
		added: string[];
		tags: string[];
		campaigns: CampaignRecord[];
	};
	editCampaign: { campaign: CampaignRecord; added: string[] };
	dropCampaign: CampaignRecord;
};
export type CreatorResult =
	| CreatorResultMap[keyof CreatorResultMap]
	| CampaignRecord[]
	| Record<string, unknown>;
