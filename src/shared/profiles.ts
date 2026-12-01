import { z } from "zod";
export type Platform = "YouTube" | "Twitch" | "Kick";
export type Picture = { type: string; data: string };
export type Profile = {
	platform: Platform;
	name: string;
	followers: string;
	pic: Picture | null;
};
export type WatchData = {
	live: boolean;
	viewers: number | null;
	title: string;
	started: number | null;
	embed: string;
};
export type ChannelProfile = Partial<Profile> &
	Partial<WatchData> & { channel: string; at?: number; live_at?: number };
export const profileRequestSchema = z.discriminatedUnion("action", [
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
export type ProfileResult = Profile | WatchData | Record<string, ChannelProfile>;
