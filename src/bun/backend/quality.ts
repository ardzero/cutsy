import { run } from "./process";
import type { Tools } from "./tools";

export type MotionPair = [number, number];
export type TimeRange = [number, number];

// Keep accumulation order identical to quality.py, including its first-frame discard.
export const bucketMotion = (pairs: MotionPair[], bucket = 2): MotionPair[] => {
	const values = pairs.length > 1 ? pairs.slice(1) : pairs;
	const buckets = new Map<number, number[]>();
	for (const [time, value] of values) {
		const index = Math.trunc(time / bucket);
		const group = buckets.get(index) ?? [];
		group.push(value);
		buckets.set(index, group);
	}
	return [...buckets]
		.sort(([a], [b]) => a - b)
		.map(([index, group]) => [
			index * bucket,
			group.reduce((sum, value) => sum + value, 0) / group.length,
		]);
};

export const staticRanges = (
	pairs: MotionPair[],
	bucket = 2,
	threshold = 0.4,
	minSeconds = 6,
): TimeRange[] => {
	const ranges: TimeRange[] = [];
	let start: number | null = null;
	for (const [time, value] of pairs) {
		if (value < threshold) {
			start ??= time;
		} else if (start !== null) {
			ranges.push([start, time]);
			start = null;
		}
	}
	if (start !== null) ranges.push([start, pairs.at(-1)![0] + bucket]);
	return ranges.filter(([a, b]) => b - a >= minSeconds);
};

export const staticOverlap = (start: number, end: number, ranges: TimeRange[]): number =>
	ranges.reduce(
		(sum, [a, b]) => sum + Math.max(0, Math.min(b, end) - Math.max(a, start)),
		0,
	);

export const rejectStatic = (start: number, end: number, ranges: TimeRange[]): boolean =>
	staticOverlap(start, end, ranges) > 0.5 * Math.max(1, end - start);

export const motionMap = async (
	tools: Tools,
	path: string,
	signal?: AbortSignal,
	bucket = 2,
): Promise<MotionPair[]> => {
	const pairs: MotionPair[] = [];
	let time = 0;
	try {
		await run(
			[
				tools.path("ffmpeg"),
				"-hide_banner",
				"-loglevel",
				"error",
				"-i",
				path,
				"-vf",
				"tblend=all_mode=difference,signalstats,metadata=print:file=-",
				"-an",
				"-f",
				"null",
				"-",
			],
			{
				signal,
				timeout: 900000,
				onLine: (line) => {
					const pts = line.match(/pts_time:([0-9.]+)/);
					if (pts) {
						time = Number(pts[1]);
						return;
					}
					const value = line.match(/lavfi\.signalstats\.YAVG=([0-9.]+)/);
					if (value) pairs.push([time, Number(value[1])]);
				},
			},
		);
	} catch {
		signal?.throwIfAborted();
		return [];
	}
	return bucketMotion(pairs, bucket);
};
