import { z } from "zod";
export type DiscoveryLive = {
	platform: string;
	viewers: number;
	title: string;
	game: string;
	thumb: string;
	gated?: boolean;
	embed?: string;
};
export type DiscoveryRow = {
	key: string;
	name: string;
	channels: Record<string, string>;
	followers: number | null;
	followers_text?: string;
	pic: string;
	group?: string;
	cover?: string;
	live?: DiscoveryLive | null;
	platform?: string;
	viewers?: number;
	title?: string;
	game?: string;
	lang?: string;
	thumb?: string;
	gated?: boolean;
};
export const discoverRequestSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("catalog") }),
	z.object({
		action: z.literal("live"),
		lang: z.string().max(10).default("en"),
		kind: z.enum(["gaming", "all"]).default("gaming"),
		count: z.number().int().min(1).max(60).default(24),
	}),
	z.object({
		action: z.literal("games"),
		games: z
			.array(z.string().min(1).max(100))
			.min(1)
			.max(6)
			.default(["Grand Theft Auto VI", "Grand Theft Auto V"]),
		count: z.number().int().min(1).max(60).default(30),
	}),
	z.object({ action: z.literal("famous") }),
	z.object({ action: z.literal("search"), query: z.string().max(200) }),
	z.object({
		action: z.literal("image"),
		url: z.string().max(2000),
		width: z.union([z.literal(160), z.literal(640)]).default(160),
	}),
]);
export type DiscoverRequest = z.input<typeof discoverRequestSchema>;
export type DiscoverResult =
	| DiscoveryRow[]
	| { type: string; data: string }
	| { langs: Record<string, string>; groups: Record<string, string> }
	| null;
