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
	z.object({ type: z.literal("updates"), check: z.boolean().default(true) }),
	z.object({ type: z.literal("updateAuto"), on: z.boolean() }),
	z.object({ type: z.literal("updateInstall") }),
	z.object({ type: z.literal("updateChannel"), channel: z.enum(["stable", "nightly"]) }),
	z.object({ type: z.literal("releaseNotes"), version: z.string().min(1).max(80) }),
]);
export type MaintenanceRequest = z.input<typeof maintenanceSchema>;
export type MaintenanceResultMap = {
	usage: ReturnType<import("../bun/backend/maintenance").UsageLedger["overview"]>;
	notices: ReturnType<import("../bun/backend/maintenance").Notices["mine"]>;
	readNotices: null;
	storage: ReturnType<import("../bun/backend/storage").Storage["info"]>;
	storageCleanup: { removed: number; bytes: number };
	storageChoose: { path: string; move: boolean } | null;
	storageCancel: null;
	storageOpen: null;
	updates: {
		update: null;
		state: ReturnType<import("../bun/backend/updates").Updates["state"]>;
		updated: ReturnType<import("../bun/backend/updates").Updates["updated"]>;
	};
	updateAuto: null;
	updateInstall: null;
	updateChannel: null;
	releaseNotes: import("../bun/backend/release-notes").ReleaseNotes;
};
export type MaintenanceResult = MaintenanceResultMap[keyof MaintenanceResultMap];
