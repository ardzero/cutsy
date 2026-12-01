import { z } from "zod";
import type { Box } from "./templates";
import type { SplitPlan } from "../bun/backend/split";
export const analysisRequestSchema = z
	.object({
		jobId: z.string().min(1),
		start: z.number().nonnegative(),
		end: z.number().positive(),
		mode: z.enum(["camera", "speakers", "quality"]),
	})
	.refine((value) => value.end > value.start && value.end - value.start <= 180, {
		message: "Choose a range up to three minutes",
	});
export type AnalysisRequest = z.infer<typeof analysisRequestSchema>;
export type AnalysisResult = {
	camera?: Box | null;
	speakers?: SplitPlan | null;
	staticRanges?: [number, number][];
	rejected?: boolean;
};
