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
			const a = Number(rawStart),
				b = Number(rawEnd);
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
	const start = Math.max(clip.start, sourceStart),
		end = Math.min(clip.end, sourceEnd);
	return end > start ? [start, end] : null;
};

/** Reject missing footage rather than joining across an unrecorded gap. */
export const selectSegments = (
	segments: readonly LiveSegment[],
	start: number,
	end: number,
) => {
	if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start)
		throw Error("Invalid clip range");
	const selected = segments
		.filter((segment) => segment.end > start && segment.start < end)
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
