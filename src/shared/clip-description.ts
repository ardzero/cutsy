import { z } from "zod";
import type { Pick } from "./model";
export const clipDescriptionSchema = z.object({
	mode: z.enum(["manual", "refresh"]),
	text: z.string().max(50000),
	title: z.string().max(500).default(""),
	uploader: z.string().max(500).default(""),
	game: z.string().max(100).default(""),
});
export type ClipDescriptionRequest = z.input<typeof clipDescriptionSchema>;
export type ClipDescriptionResult = Pick;
