import { z } from "zod";
export const maintenanceSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("usage") }),
	z.object({
		type: z.literal("notices"),
		limit: z.number().int().min(1).max(100).default(40),
	}),
	z.object({ type: z.literal("readNotices") }),
	z.object({ type: z.literal("storage") }),
	z.object({ type: z.literal("storageCleanup") }),
	z.object({ type: z.literal("storageChoose"), move: z.boolean().default(true) }),
	z.object({ type: z.literal("storageCancel") }),
	z.object({ type: z.literal("storageOpen") }),
	z.object({ type: z.literal("updates"), force: z.boolean().default(false) }),
	z.object({ type: z.literal("updateAuto"), on: z.boolean() }),
	z.object({ type: z.literal("updateInstall") }),
	z.object({ type: z.literal("alertSettings") }),
	z.object({
		type: z.literal("alertSave"),
		discordWebhook: z.string().max(1000).optional(),
		telegramToken: z.string().max(300).optional(),
		telegramChat: z.string().max(200),
		digestHour: z.number().int().min(0).max(23),
	}),
	z.object({ type: z.literal("alertTest") }),
]);
export type MaintenanceRequest = z.input<typeof maintenanceSchema>;
export type MaintenanceResult =
	| ReturnType<import("../bun/backend/usage").UsageLedger["overview"]>
	| ReturnType<import("../bun/backend/notices").Notices["mine"]>
	| ReturnType<import("../bun/backend/storage").Storage["info"]>
	| {
			update: import("../bun/backend/updates").UpdateResult | null;
			state: ReturnType<import("../bun/backend/updates").Updates["state"]>;
			updated: ReturnType<import("../bun/backend/updates").Updates["updated"]>;
	  }
	| {
			discordConfigured: boolean;
			telegramConfigured: boolean;
			telegramChat: string;
			digestHour: number;
	  }
	| { path: string; move: boolean }
	| { problems: string[] }
	| { removed: number; bytes: number }
	| null;
