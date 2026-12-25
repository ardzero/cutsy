import { z } from "zod";

export type CampaignListing = {
	id: string;
	title: string;
	brand: string;
	category: string;
	about: string;
	rate: number;
	pool: boolean;
	budget: number;
	spent: number;
	left: number;
	creators: number;
	platforms: (string | undefined)[];
	verified: boolean;
	apply: boolean;
	launched: number;
	thumb: string;
	logo: string;
	url: string;
};

export type CampaignPayout = {
	platform: string | undefined;
	rate: number;
	min: number;
	max: number;
};

export type CampaignDetail = {
	id: string;
	title: string;
	brief: string;
	payouts: CampaignPayout[];
	rules: number;
	requirements: number;
	files: number;
	approval: boolean;
	url: string;
	source: string;
};

const id = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
export const campaignRequestSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("list") }),
	z.object({ action: z.literal("detail"), id }),
	z.object({ action: z.literal("forCreator"), id }),
	z.object({ action: z.literal("logo"), id }),
	z.object({ action: z.literal("readBrief"), text: z.string().max(10000) }),
]);
export type CampaignRequest = z.input<typeof campaignRequestSchema>;
export type CampaignResultMap = {
	list: CampaignListing[];
	detail: CampaignDetail;
	forCreator: Record<string, unknown>;
	logo: { type: string; data: string } | null;
	readBrief: { tags: string[]; names: string[] };
};
export type CampaignResult = CampaignResultMap[keyof CampaignResultMap];
