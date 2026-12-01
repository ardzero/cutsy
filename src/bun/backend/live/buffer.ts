import { existsSync, readFileSync, readdirSync, statfsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { atomicJson, readJson } from "./capture";
import {
	SegmentClock,
	keepFrom,
	selectSegments,
	type LiveSegment,
	type SegmentClockState,
} from "./segments";
import { z } from "zod";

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

/** Only newline-terminated CSV records prove ffmpeg has closed a piece. */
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
		this.segments = (state?.segments ?? []).filter((segment) =>
			existsSync(join(directory, segment.name)),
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
				this.save();
			}
		}
	}
	lease(start: number, end: number) {
		const segments = selectSegments(this.segments, start, end);
		const id = crypto.randomUUID();
		this.pins.set(id, new Set(segments.map((segment) => segment.name)));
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
	/** Caller must prove the recorder is gone before removing unlisted, partial files. */
	removePartials(recorderGone: boolean) {
		if (!recorderGone) throw Error("Recorder still owns partial segments");
		for (const name of readdirSync(this.directory)) {
			if (/^p\d+_\d+\.ts$/.test(name) && !this.seen.has(name))
				unlinkSync(join(this.directory, name));
		}
	}
}

export const belowDiskReserve = (directory: string, reserveBytes = 512 * 1024 * 1024) => {
	if (!Number.isFinite(reserveBytes) || reserveBytes < 0)
		throw Error("Invalid disk reserve");
	const disk = statfsSync(directory);
	return disk.bavail * disk.bsize < reserveBytes;
};
