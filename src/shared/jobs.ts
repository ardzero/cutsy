import { z } from "zod";
import { wordSchema, styleSchema, type Clip } from "./model";

export const textChangesSchema = z.object({
	title: z.string().optional(),
	description: z.string().optional(),
	hashtags: z.union([z.string(), z.array(z.union([z.string(), z.number()]))]).optional(),
	draft: z.record(z.string(), z.unknown()).nullable().optional(),
});
export const renderChangesSchema = z.object({
	start: z.number().finite().nonnegative().optional(),
	end: z.number().finite().positive().optional(),
	hook: z.string().max(60).optional(),
	title: z.string().max(100).optional(),
	description: z.string().max(2000).optional(),
	hashtags: z.array(z.string()).max(30).optional(),
	style: styleSchema.optional(),
	words: z.array(wordSchema).max(20000).optional(),
	templateId: z.string().optional(),
});
export const jobRequestSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.enum(["text", "postText"]),
		id: z.string(),
		changes: textChangesSchema,
	}),
	z.object({
		type: z.enum(["render", "duplicate"]),
		id: z.string(),
		changes: renderChangesSchema,
	}),
	z.object({ type: z.literal("spoken"), id: z.string() }),
	z.object({
		type: z.literal("sources"),
		creatorId: z.string(),
		limit: z.number().int().min(1).max(100).default(8),
	}),
	z.object({ type: z.literal("queue") }),
	z.object({ type: z.literal("restyle") }),
	z.object({ type: z.literal("housekeep") }),
]);
export type JobRequest = z.infer<typeof jobRequestSchema>;
export type JobResponse = {
	jobId?: string;
	clip?: Clip;
	spoken?: string;
	sourceJobIds?: string[];
	queue?: {
		epoch: number;
		busy: number;
		waiting: number;
		running: number;
		etaSeconds?: number;
		ahead: Record<string, number>;
	};
};
export type TextChanges = z.infer<typeof textChangesSchema>;
export type RenderChanges = z.infer<typeof renderChangesSchema>;
