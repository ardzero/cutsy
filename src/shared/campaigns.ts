import { z } from "zod";
const id = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
export const campaignRequestSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("list") }),
	z.object({ action: z.literal("detail"), id }),
	z.object({ action: z.literal("forCreator"), id }),
	z.object({ action: z.literal("logo"), id }),
	z.object({ action: z.literal("readBrief"), text: z.string().max(10000) }),
]);
export type CampaignRequest = z.input<typeof campaignRequestSchema>;
export type CampaignResult =
	| Record<string, unknown>
	| Record<string, unknown>[]
	| { type: string; data: string }
	| null;
