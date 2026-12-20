import { existsSync, readFileSync, readdirSync, statfsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { atomicJson, readJson } from "./session";

export interface LiveSegment {
	name: string;
	start: number;
	end: number;
}

export interface SegmentClockState {
	clock: number;
	ends: Record<number, number>;
	fixed: Record<string, number>;
}

/** Places finalized pieces on a continuous clock, retaining real lost-piece gaps. */
export class SegmentClock {
	constructor(readonly state: SegmentClockState = { clock: 0, ends: {}, fixed: {} }) {}

	place(
		part: number,
		rows: readonly (readonly string[])[],
		duration: (name: string) => number,
		exists: (name: string) => boolean = () => true,
	): LiveSegment[] {
		const segments: LiveSegment[] = [];
		for (const row of rows) {
			const [name, rawStart, rawEnd] = row;
			if (!name || !/^p\d+_\d+\.ts$/.test(name) || !rawStart?.trim() || !rawEnd?.trim())
				continue;
			const a = Number(rawStart);
			const b = Number(rawEnd);
			if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
			let length = b - a;
			if (length < 1 || length > 24) {
				const measured = this.state.fixed[name] ?? duration(name);
				if (Number.isFinite(measured) && measured >= 0) {
					length = measured;
					this.state.fixed[name] = measured;
				} else length = length >= 0 && length < 1 ? length : 6;
			}
			if (length <= 0) continue;
			const previous = this.state.ends[part];
			const gap = previous === undefined ? 0 : a - previous;
			const start = this.state.clock + (gap > 0.5 && gap <= 120 ? gap : 0);
			this.state.ends[part] = b;
			if (exists(name)) segments.push({ name, start, end: start + length });
			this.state.clock = start + length;
		}
		return segments;
	}
}

export const keepFrom = (
	clock: number,
	bufferMinutes: number,
	waiting: readonly { start: number; hasSource: boolean }[],
) =>
	Math.min(
		clock - bufferMinutes * 60,
		...waiting.filter((clip) => !clip.hasSource).map((clip) => clip.start - 38),
	);

export const clipSpan = (
	clip: { start: number; end: number },
	sourceStart: number,
	sourceEnd: number,
): [number, number] | null => {
	if (clip.end > sourceEnd + 1) return null;
	const start = Math.max(clip.start, sourceStart);
	const end = Math.min(clip.end, sourceEnd);
	return end > start ? [start, end] : null;
};

export const selectSegments = (
	segments: readonly LiveSegment[],
	start: number,
	end: number,
) => {
	if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start)
		throw Error("Invalid clip range");
	const selected = segments
		.filter((s) => s.end > start && s.start < end)
		.sort((a, b) => a.start - b.start);
	let covered = start;
	for (const segment of selected) {
		if (segment.start > covered + 0.1) throw Error("That clip crosses missing footage");
		covered = Math.max(covered, segment.end);
	}
	if (covered < end - 1 || !selected.length)
		throw Error("That clip is outside the retained buffer");
	return selected;
};

const checkpointSchema = z.object({
	clock: z.object({
		clock: z.number().nonnegative(),
		ends: z.record(z.string(), z.number()),
		fixed: z.record(z.string(), z.number()),
	}),
	seen: z.array(z.string().regex(/^p\d+_\d+\.ts$/)),
	segments: z.array(
		z.object({
			name: z.string().regex(/^p\d+_\d+\.ts$/),
			start: z.number().nonnegative(),
			end: z.number().positive(),
		}),
	),
});

export const finalizedRows = (csv: string) =>
	csv
		.split("\n")
		.slice(0, -1)
		.flatMap((line) => {
			const match = line.trim().match(/^"?(p\d+_\d+\.ts)"?,([^,]+),([^,]+)$/);
			if (
				!match ||
				!Number.isFinite(Number(match[2])) ||
				!Number.isFinite(Number(match[3]))
			)
				return [];
			return [[match[1]!, match[2]!, match[3]!]];
		});

export class RollingBuffer {
	readonly clock: SegmentClock;
	readonly seen: Set<string>;
	segments: LiveSegment[];
	private readonly pins = new Map<string, Set<string>>();

	constructor(readonly directory: string) {
		const checkpoint = checkpointSchema.safeParse(
			readJson(join(directory, "buffer.json")),
		);
		if (!checkpoint.success && existsSync(join(directory, "buffer.json")))
			throw Error("Invalid live buffer checkpoint");
		const state = checkpoint.success ? checkpoint.data : undefined;
		this.clock = new SegmentClock(state?.clock as SegmentClockState | undefined);
		this.seen = new Set(state?.seen);
		this.segments = (state?.segments ?? []).filter((s) =>
			existsSync(join(directory, s.name)),
		);
	}

	private save() {
		atomicJson(join(this.directory, "buffer.json"), {
			clock: this.clock.state,
			seen: [...this.seen],
			segments: this.segments,
		});
	}

	async scan(duration: (path: string) => Promise<number>) {
		const lists = readdirSync(this.directory)
			.filter((name) => /^p\d+\.csv$/.test(name))
			.sort((a, b) => Number(a.slice(1, -4)) - Number(b.slice(1, -4)));
		let changed = false;
		for (const list of lists) {
			for (const row of finalizedRows(readFileSync(join(this.directory, list), "utf8"))) {
				const name = row[0]!;
				if (this.seen.has(name)) continue;
				const path = join(this.directory, name);
				const length = Number(row[2]) - Number(row[1]);
				const measured =
					(length < 1 || length > 24) && existsSync(path) ? await duration(path) : length;
				this.segments.push(
					...this.clock.place(
						Number(list.slice(1, -4)),
						[row],
						() => measured,
						() => existsSync(path),
					),
				);
				this.seen.add(name);
				changed = true;
			}
		}
		if (changed) this.save();
	}

	lease(start: number, end: number) {
		const segments = selectSegments(this.segments, start, end);
		const id = crypto.randomUUID();
		this.pins.set(id, new Set(segments.map((s) => s.name)));
		return {
			segments,
			release: () => {
				this.pins.delete(id);
			},
		};
	}

	retain(
		minutes: number,
		waiting: readonly { start: number; hasSource: boolean }[] = [],
	) {
		if (!Number.isFinite(minutes) || minutes < 0) throw Error("Invalid buffer retention");
		const cutoff = keepFrom(this.clock.state.clock, minutes, waiting);
		const pinned = new Set([...this.pins.values()].flatMap((names) => [...names]));
		this.segments = this.segments.filter((segment) => {
			if (segment.end >= cutoff || pinned.has(segment.name)) return true;
			unlinkSync(join(this.directory, segment.name));
			return false;
		});
		this.save();
	}

	removePartials(recorderGone: boolean) {
		if (!recorderGone) throw Error("Recorder still owns partial segments");
		for (const name of readdirSync(this.directory))
			if (/^p\d+_\d+\.ts$/.test(name) && !this.seen.has(name))
				unlinkSync(join(this.directory, name));
	}
}

export const belowDiskReserve = (directory: string, reserveBytes = 512 * 1024 * 1024) => {
	if (!Number.isFinite(reserveBytes) || reserveBytes < 0)
		throw Error("Invalid disk reserve");
	const disk = statfsSync(directory);
	return disk.bavail * disk.bsize < reserveBytes;
};
