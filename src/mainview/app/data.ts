import { api } from "../lib/api";
import { useLive } from "../lib/resource";
import type { CampaignRecord, CreatorRecord } from "../../shared/creators";
import type { ChannelProfile } from "../../shared/profiles";

export type CreatorRow = CreatorRecord & {
	live_job: string | null;
	log?: { t: number; msg: string }[];
	profile?: ChannelProfile;
	profiles?: Record<string, ChannelProfile>;
	auto_watch?: boolean;
	lang?: string;
};

export const useCreators = () =>
	useLive("snapshot:creators", async () => {
		const rows = await api.creator({ action: "list" });
		return (Array.isArray(rows) ? rows : []) as CreatorRow[];
	});

export type UsageOverview = {
	ready: boolean;
	provider: string;
	model: string;
	problem: string;
	today_calls: number;
	today_tokens: number;
	calls_total: number;
	tokens_total: number;
	daily: { day: string; tokens: number; calls: number }[];
	by_purpose: [string, number, number][];
	by_creator: [string, number, number][];
	recent: {
		t: number;
		tokens: number;
		purpose: string;
		where: string;
		creator_name: string;
	}[];
};
export const useUsage = () =>
	useLive(
		"snapshot:usage",
		async () => (await api.maintenance({ type: "usage" })) as unknown as UsageOverview,
	);

export type Notice = {
	id: number;
	t: number;
	kind: string;
	title: string;
	body: string;
	link: string;
	read: boolean;
};
export const useNotices = () =>
	useLive(
		"snapshot:notices",
		async () =>
			(await api.maintenance({ type: "notices", limit: 40 })) as unknown as {
				unread: number;
				items: Notice[];
			},
	);

export type UpdateState = {
	update: {
		latest?: string;
		behind?: number;
		restart?: boolean;
		notes?: string[];
	} | null;
	state: { doing?: boolean; can?: boolean; pct?: number; error?: string } & Record<
		string,
		unknown
	>;
	updated: { version?: string } | null;
};
export const useUpdates = () =>
	useLive(
		"updates",
		async () => (await api.maintenance({ type: "updates" })) as unknown as UpdateState,
	);

/* Live status of one channel profile, used for Live and Rec tags. */
export const liveOn = (creator: CreatorRow) =>
	Object.entries(creator.profiles ?? {})
		.filter(
			([key, profile]) => profile.live && creator.channels?.[key] === profile.channel,
		)
		.sort(
			([a, p], [b, q]) =>
				Number(q.channel === creator.channel) - Number(p.channel === creator.channel) ||
				a.localeCompare(b),
		);

export const PLATFORM_NAMES: Record<string, string> = {
	youtube: "YouTube",
	twitch: "Twitch",
	kick: "Kick",
};

export const formatCount = (value: unknown) => {
	const n = Number(value) || 0;
	if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
	if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
	return String(n);
};

export const timeAgo = (seconds: number) => {
	const s = Date.now() / 1000 - seconds;
	if (s < 60) return "just now";
	if (s < 3600) return `${Math.floor(s / 60)} min ago`;
	if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
	return new Date(seconds * 1000).toLocaleDateString([], {
		day: "numeric",
		month: "short",
	});
};

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const greeting = () => {
	const hour = new Date().getHours();
	if (hour < 12) return "Good morning";
	if (hour < 18) return "Good afternoon";
	return "Good evening";
};

/* The user's own campaigns and where each one is used. */
/* The campaign a job was made for. Older jobs store it as `campaign`. */
export const jobCampaignKey = (job: { checkpoint: Record<string, unknown> }) =>
	String(job.checkpoint.campaign || job.checkpoint.campaignKey || "");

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
export const useCampaignLibrary = () =>
	useLive("snapshot:campaign-library", async () => {
		const result = (await api.creator({ action: "library" })) as CampaignLibrary | null;
		return { campaigns: result?.campaigns ?? [], usage: result?.usage ?? {} };
	});
