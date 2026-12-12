import { z } from "zod";
import { analysisRequestSchema } from "./analysis";
import { cleanLook } from "./templates";
import { cleanHook, cleanDescription } from "./clip-text";

export const wordSchema = z
	.object({
		w: z.string().max(200),
		s: z.number().nonnegative(),
		e: z.number().nonnegative(),
	})
	.refine((w) => w.e >= w.s, "Word ends before it starts");
export type Word = z.infer<typeof wordSchema>;
export const pickSchema = z
	.object({
		start: z.number().nonnegative(),
		end: z.number().positive(),
		score: z.number().min(0).max(100),
		category: z
			.enum(["funny", "fail", "clutch", "rage", "shock", "take", "story", "other"])
			.default("other"),
		hook: z.string().max(120),
		title: z.string().max(200),
		description: z.string().max(1000).default(""),
		hashtags: z.array(z.string().max(60)).max(12).default([]),
		highlight_words: z.array(z.string().max(60)).max(12).default([]),
		reason: z.string().max(500).default(""),
	})
	.refine((p) => p.end > p.start, "Clip ends before it starts");
export type Pick = z.infer<typeof pickSchema>;
export const styleSchema = z.object({
	look: z.unknown().transform(cleanLook).optional(),
	layout: z.enum(["blur", "crop", "gameplay", "facecam", "podcast"]).default("blur"),
	preset: z.enum(["bounce", "clean", "hype"]).default("bounce"),
	font: z.string().max(80).default("Poppins"),
	fontSize: z.number().min(20).max(140).default(64),
	color: z
		.string()
		.regex(/^#[0-9a-f]{6}$/i)
		.default("#ffffff"),
	highlight: z
		.string()
		.regex(/^#[0-9a-f]{6}$/i)
		.default("#ffcc00"),
	hook: z.boolean().default(true),
	captions: z.boolean().default(true),
	emoji: z.boolean().default(true),
	captionY: z.number().min(10).max(90).default(68),
	cam: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable().default(null),
});
export type Style = z.infer<typeof styleSchema>;
export const optionsSchema = z
	.object({
		language: z.enum(["en", "ar"]).default("en"),
		captionLanguage: z
			.enum(["auto", "rom", "en", "ur", "hi", "es", "pt", "fr", "de", "it", "id", "tr"])
			.default("auto"),
		captions: z.boolean().default(true),
		hookText: z.string().max(10000).transform(cleanHook).optional(),
		descriptionText: z.string().max(10000).transform(cleanDescription).optional(),
		rangeStart: z.number().nonnegative().nullable().default(null),
		rangeEnd: z.number().nonnegative().nullable().default(null),
		minLength: z.number().min(5).max(120).default(15),
		maxLength: z.number().min(10).max(180).default(60),
		maxClips: z.number().int().min(1).max(20).default(6),
		force: z.boolean().default(false),
		game: z.string().max(120).default(""),
		focus: z.string().max(2000).default(""),
		creatorId: z.string().nullable().default(null),
		campaignId: z.string().nullable().default(null),
		templateId: z.string().nullable().default(null),
		style: styleSchema.default(() => styleSchema.parse({})),
	})
	.refine(
		(o) => o.maxLength >= o.minLength,
		"Maximum clip length cannot be shorter than the minimum",
	)
	.refine(
		(o) => o.rangeEnd === null || o.rangeEnd > (o.rangeStart ?? 0),
		"The end of the chosen part must be after its start",
	);
export type ImportOptions = z.input<typeof optionsSchema>;
export type Options = z.infer<typeof optionsSchema>;
export type JobState = "queued" | "running" | "succeeded" | "failed" | "cancelled";
export interface Job {
	id: string;
	title: string;
	source: string;
	kind: "file" | "url" | "live" | "render" | "cleanup";
	state: JobState;
	stage: string;
	progress: number;
	options: Options;
	checkpoint: Record<string, unknown>;
	error: string | null;
	createdAt: number;
	updatedAt: number;
}
export interface Clip extends Pick {
	asked?: boolean;
	transcriptEdits?: { start: number; end: number; words: Word[] }[];
	trimBounds?: { start: number; end: number };
	captionCache?: { key: string; words: Word[] };
	translationCache?: { key: string; words: Word[] };
	retainedSource?: { path: string; start: number; end: number; shrunk?: boolean };
	draft?: {
		hook?: string;
		template?: string;
		style?: string;
		layout?: string;
		start?: number;
		end?: number;
		words?: Word[];
	};
	fixedDescription?: boolean;
	hashtags_in_description?: boolean;
	script?: string;
	facecam?: [number, number, number, number];
	id: string;
	jobId: string;
	words: Word[];
	style: Style;
	state: JobState | "dropped";
	heard?: {
		start: number;
		end: number;
		lang: string;
		words: Word[];
		raw?: boolean;
		proofread?: boolean;
	};
	error: string | null;
	revision: number;
	renderedRevision: number;
	file: string | null;
}
export interface Entity {
	id: string;
	kind: string;
	name: string;
	data: Record<string, unknown>;
	updatedAt: number;
}
export interface Usage {
	id: number;
	time: number;
	provider: string;
	model: string;
	purpose: string;
	input: number;
	output: number;
	jobId: string | null;
}
export interface Event {
	id: number;
	time: number;
	title: string;
	detail: string;
	read: boolean;
}
export interface Post {
	id: string;
	clipId: string;
	accountId: string;
	at: number;
	state: string;
	data: Record<string, unknown>;
	error: string | null;
}
export interface Snapshot {
	queueEpoch?: number;
	jobs: Job[];
	clips: Clip[];
	creators: Entity[];
	templates: Entity[];
	campaigns: Entity[];
	accounts: Entity[];
	posts: Post[];
	events: Event[];
	usage: Usage[];
	settings: Record<string, unknown>;
	tools: Record<string, boolean>;
	storage: { path: string; free: number; total: number };
	ai: { provider: string; models: string[]; baseUrl: string; hasKey: boolean };
}
export const entityInput = z.object({
	id: z.string().optional(),
	kind: z.enum(["creator", "template", "campaign"]),
	name: z.string().trim().min(1).max(200),
	data: z.record(z.string(), z.unknown()),
});
export const stagedFileSchema = z.object({
	id: z.uuid(),
	name: z.string().min(1).max(500),
	size: z.number().int().nonnegative(),
});
export type StagedFile = z.infer<typeof stagedFileSchema>;
export const dropChunkSchema = z.object({
	id: z.uuid(),
	name: z.string().min(1).max(500),
	size: z.number().int().positive(),
	offset: z.number().int().nonnegative(),
	base64: z.string().min(1).max(1400000),
});
export type DropChunk = z.infer<typeof dropChunkSchema>;
export const stagedSelectionSchema = z.object({
	files: z.array(stagedFileSchema).max(5),
	skipped: z.number().int().nonnegative(),
});
export const importPreviewSchema = z.object({
	url: z.url(),
	title: z.string().max(200),
	uploader: z.string().max(200),
	duration: z.number().finite().nonnegative(),
	thumbnail: z.string().max(800100),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;
// Import ranges are validated together after resolving inherited fields in Jobs.options.
const importFields = z.object(optionsSchema.shape);
export const actionSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("batchDelete"),
		jobIds: z.array(z.string()).max(300).default([]),
		clipIds: z.array(z.string()).max(300).default([]),
	}),
	z.object({ type: z.literal("exportClips"), ids: z.array(z.string()).min(1).max(300) }),
	z.object({
		type: z.literal("templateAdd"),
		name: z.string(),
		look: z.unknown().transform(cleanLook),
		default: z.boolean().default(false),
	}),
	z.object({
		type: z.literal("templateEdit"),
		id: z.string(),
		name: z.string().optional(),
		look: z.unknown().transform(cleanLook).optional(),
	}),
	z.object({
		type: z.literal("templateDuplicate"),
		id: z.string(),
		name: z.string().optional(),
	}),
	z.object({ type: z.enum(["templateDelete", "templateDefault"]), id: z.string() }),
	z.object({ type: z.literal("templateList") }),
	z.object({ type: z.literal("templateSample") }),
	z.object({ type: z.literal("templateSampleVideos") }),
	z.object({ type: z.literal("templateSampleThumb"), jobId: z.string() }),
	z.object({
		type: z.literal("templatePreview"),
		id: z
			.string()
			.regex(/^[a-z0-9-]+$/)
			.max(80),
		look: z.unknown().transform(cleanLook),
		duration: z.number().min(0.25).max(10).default(3),
	}),
	z.object({ type: z.literal("templateSamplePick"), jobId: z.string() }),
	analysisRequestSchema.safeExtend({ type: z.literal("analyzeVideo") }),
	z.object({
		type: z.literal("pickImportFiles"),
		existing: z.array(z.uuid()).max(5).default([]),
		linkCount: z.number().int().min(0).max(5).default(0),
	}),
	z.object({ type: z.literal("discardImportFile"), id: z.uuid() }),
	z.object({ type: z.literal("previewImportUrl"), url: z.string().min(1).max(2000) }),
	z.object({
		type: z.literal("importBatch"),
		fileIds: z.array(z.uuid()).max(5),
		urls: z.array(z.string().min(1).max(2000)).max(5),
		options: importFields,
	}),

	z.object({
		type: z.literal("importUrl"),
		url: z.url().max(2000),
		options: importFields,
	}),
	z.object({ type: z.literal("importFiles"), options: importFields }),
	z.object({
		type: z.enum(["cancelJob", "retryJob", "deleteJob", "deleteClip"]),
		id: z.string(),
	}),
	z.object({
		type: z.literal("saveClip"),
		id: z.string(),
		changes: z.object({
			start: z.number().nonnegative(),
			end: z.number().positive(),
			hook: z.string().max(120),
			title: z.string().max(200),
			description: z.string().max(2000),
			hashtags: z.array(z.string().max(60)).max(12),
			words: z.array(wordSchema).max(20000),
			style: styleSchema,
		}),
		render: z.boolean().default(false),
	}),
	z.object({
		type: z.literal("manualClip"),
		jobId: z.string(),
		start: z.number().nonnegative(),
		end: z.number().positive(),
	}),
	z.object({
		type: z.literal("listModels"),
		draft: z
			.object({
				provider: z.string(),
				baseUrl: z.string().max(500),
				key: z.string().max(1000).optional(),
			})
			.optional(),
	}),
	z.object({ type: z.literal("installSpeech"), id: z.enum(["speech-en", "speech-ar"]) }),
	z.object({ type: z.literal("removeTool"), id: z.string() }),
	z.object({ type: z.literal("saveEntity"), entity: entityInput }),
	z.object({ type: z.literal("deleteEntity"), id: z.string() }),
	z.object({
		type: z.literal("saveSettings"),
		settings: z.record(z.string(), z.unknown()),
	}),
	z.object({
		type: z.literal("saveAI"),
		provider: z.string(),
		models: z.array(z.string().max(120)).min(1).max(5),
		baseUrl: z.string().max(500),
		key: z.string().max(1000).optional(),
	}),
	z.object({
		type: z.enum(["testAI", "readEvents", "setupTools", "openStorage", "pickStorage"]),
	}),
	z.object({ type: z.enum(["openClip", "exportClip"]), id: z.string() }),
	z.object({
		type: z.literal("startLive"),
		creatorId: z.string().optional(),
		url: z.string().optional(),
		options: optionsSchema.optional(),
	}),
	z.object({ type: z.enum(["resumeLive", "liveState"]), id: z.string() }),
	z.object({
		type: z.literal("clipLast"),
		id: z.string(),
		seconds: z.number().min(5).max(180),
	}),
	z.object({ type: z.literal("stopLive"), id: z.string() }),
	z.object({
		type: z.literal("clipLive"),
		id: z.string(),
		seconds: z.number().min(5).max(180),
	}),
	z.object({
		type: z.literal("discover"),
		query: z.string().max(200),
		category: z.enum(["live", "famous", "campaigns", "search"]),
	}),
	z.object({
		type: z.literal("connect"),
		platform: z.enum(["youtube", "instagram", "tiktok"]),
	}),
	z.object({
		type: z.literal("queuePost"),
		clipId: z.string(),
		accountId: z.string(),
		at: z.number().nonnegative(),
	}),
	z.object({
		type: z.literal("postAction"),
		id: z.string(),
		action: z.enum(["cancel", "retry", "now"]),
	}),
	z.object({
		type: z.literal("saveSecret"),
		name: z.enum([
			"googleClientSecret",
			"instagramClientSecret",
			"tiktokClientSecret",
			"discordWebhook",
			"telegramToken",
		]),
		value: z.string().max(2000),
	}),
	z.object({ type: z.literal("checkUpdates") }),
]);
type ParsedAction = z.infer<typeof actionSchema>;
export type Action =
	| Exclude<ParsedAction, { type: "importBatch" }>
	| (Omit<Extract<ParsedAction, { type: "importBatch" }>, "options"> & {
			options: ImportOptions;
	  });
export type ActionResult = { ok: true; data?: unknown } | { ok: false; error: string };
