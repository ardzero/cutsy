import { existsSync, statfsSync } from "node:fs";

/** Split a literal command line. Anything containing spaces or user input is passed separately. */
export const argv = (command: string) => command.split(" ");

export const errorText = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

export const isActive = ({ state }: { state: string }) =>
	state === "queued" || state === "running";

/** A cancelled job keeps its files open until its worker has stopped. */
export const isBusy = (job: { state: string; stage: string }) =>
	isActive(job) || job.stage === "Stopping";

export const obj = (v: unknown): Record<string, unknown> =>
	v !== null && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: {};

/** Drop blanks and repeats, ignoring case. The first spelling wins. */
export const uniqueText = (values: string[]) => {
	const seen = new Map<string, string>();
	for (const value of values) {
		const key = value.toLowerCase();
		if (value && !seen.has(key)) seen.set(key, value);
	}
	return [...seen.values()];
};

export const withoutText = (values: string[], known: string[]) => {
	const skip = new Set(known.map((value) => value.toLowerCase()));
	return values.filter((value) => !skip.has(value.toLowerCase()));
};

/** Evict the oldest entries of an insertion-ordered collection. */
export const trimOldest = <K>(
	items: { size: number; keys(): Iterator<K>; delete(key: K): boolean },
	limit: number,
) => {
	while (items.size > limit) items.delete(items.keys().next().value!);
};

export const withTimeout = (milliseconds: number, signal?: AbortSignal | null) => {
	const timeout = AbortSignal.timeout(milliseconds);
	return signal ? AbortSignal.any([signal, timeout]) : timeout;
};

export const dataURI = (picture: { type: string; data: string } | null) =>
	picture ? `data:${picture.type};base64,${picture.data}` : "";

/** Let a cancellation escape a catch block that otherwise falls back. */
export const rethrowAbort = (error: unknown, signal: AbortSignal) => {
	signal.throwIfAborted();
	if (error instanceof Error && error.name === "AbortError") throw error;
};

/** Checkpoints are loosely typed, so narrow a saved path and confirm it is still there. */
export const existingFile = (path: unknown) =>
	typeof path === "string" && existsSync(path) ? path : undefined;

export const freeBytes = (folder: string) => {
	const disk = statfsSync(folder);
	return disk.bavail * disk.bsize;
};

/** Local calendar day as YYYY-MM-DD. */
export const dayKey = (date: Date) =>
	[date.getFullYear(), date.getMonth() + 1, date.getDate()]
		.map((part) => String(part).padStart(2, "0"))
		.join("-");
