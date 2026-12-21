import { z } from "zod";
export type Platform = "YouTube" | "Twitch" | "Kick";
export type Picture = { type: string; data: string };
export type Profile = {
	platform: Platform;
	name: string;
	followers: string;
	pic: Picture | null;
};
export type ProfilePreview = Omit<Profile, "pic"> & { pic: string };
export type WatchData = {
	live: boolean;
	viewers: number | null;
	title: string;
	started: number | null;
	embed: string;
};
export type ChannelProfile = Partial<Profile> &
	Partial<WatchData> & { channel: string; at?: number; live_at?: number };
export type ChannelVideo = {
	id: string;
	title: string;
	url: string;
	duration: number;
	timestamp: number | null;
	live: boolean;
	viewers: number | null;
};
export const profileRequestSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("videos"), channel: z.string().max(500) }),
	z.object({
		action: z.literal("avatar"),
		creatorId: z.string().max(100),
		platform: z.string().max(10).default(""),
	}),
	z.object({
		action: z.literal("refresh"),
		creatorId: z.string().max(100),
		force: z.boolean().default(false),
	}),
	z.object({ action: z.literal("preview"), channel: z.string().max(500) }),
	z.object({
		action: z.literal("watch"),
		channel: z.string().max(500),
		force: z.boolean().default(false),
	}),
]);
export type ProfileRequest = z.input<typeof profileRequestSchema>;
export type ProfileResultMap = {
	videos: ChannelVideo[];
	avatar: Picture | null;
	refresh: Record<string, ChannelProfile>;
	preview: ProfilePreview;
	watch: WatchData;
};
export type ProfileResult = ProfileResultMap[keyof ProfileResultMap] | Profile;
