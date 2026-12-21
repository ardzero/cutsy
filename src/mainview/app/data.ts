import { api } from "../lib/api";
import { useLive } from "../lib/resource";
import type { CampaignLibrary, CampaignUsage, CreatorRow } from "../../shared/creators";
import type { MaintenanceResultMap } from "../../shared/maintenance";

export type { CampaignLibrary, CampaignUsage, CreatorRow };

export const useCreators = () =>
	useLive("snapshot:creators", async () => {
		const rows = await api.creator({ action: "list" });
		return Array.isArray(rows) ? rows : [];
	});

export type UsageOverview = MaintenanceResultMap["usage"];
export const useUsage = () =>
	useLive("snapshot:usage", () => api.maintenance({ type: "usage" }));

export type Notice = MaintenanceResultMap["notices"]["items"][number];
export const useNotices = () =>
	useLive("snapshot:notices", () => api.maintenance({ type: "notices", limit: 40 }));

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

export const useCampaignLibrary = () =>
	useLive("snapshot:campaign-library", async () => {
		const result = await api.creator({ action: "library" });
		return { campaigns: result?.campaigns ?? [], usage: result?.usage ?? {} };
	});
