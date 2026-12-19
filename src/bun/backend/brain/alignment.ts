// Adapted from the frozen reference; attribution and MIT terms in NOTICE.
import type { Word } from "../../../shared/model";
export interface Match {
	a: number;
	b: number;
	size: number;
}
export function matchingBlocks<T>(a: readonly T[], b: readonly T[]): Match[] {
	const matches: Match[] = [];
	// SequenceMatcher ignores frequent tokens as seeds in long passages, then
	// extends the resulting anchors across those tokens.
	const counts = new Map<T, number>();
	for (const token of b) counts.set(token, (counts.get(token) ?? 0) + 1);
	const popular = new Set(
		[...counts]
			.filter(([, count]) => b.length >= 200 && count > Math.floor(b.length / 100) + 1)
			.map(([token]) => token),
	);
	function find(aStart: number, aEnd: number, bStart: number, bEnd: number) {
		let bestA = aStart,
			bestB = bStart,
			size = 0,
			previous = new Map<number, number>();
		for (let i = aStart; i < aEnd; i++) {
			const current = new Map<number, number>();
			for (let j = bStart; j < bEnd; j++)
				if (a[i] === b[j] && !popular.has(b[j]!)) {
					const length = (previous.get(j - 1) ?? 0) + 1;
					current.set(j, length);
					if (length > size) {
						size = length;
						bestA = i - length + 1;
						bestB = j - length + 1;
					}
				}
			previous = current;
		}
		while (bestA > aStart && bestB > bStart && a[bestA - 1] === b[bestB - 1]) {
			bestA--;
			bestB--;
			size++;
		}
		while (
			bestA + size < aEnd &&
			bestB + size < bEnd &&
			a[bestA + size] === b[bestB + size]
		)
			size++;
		if (!size) return;
		find(aStart, bestA, bStart, bestB);
		matches.push({ a: bestA, b: bestB, size });
		find(bestA + size, aEnd, bestB + size, bEnd);
	}
	find(0, a.length, 0, b.length);
	const merged: Match[] = [];
	for (const match of matches) {
		const previous = merged.at(-1);
		if (
			previous &&
			previous.a + previous.size === match.a &&
			previous.b + previous.size === match.b
		)
			previous.size += match.size;
		else merged.push({ ...match });
	}
	merged.push({ a: a.length, b: b.length, size: 0 });
	return merged;
}
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function quiet(
	pcm: Int16Array | null,
	time: number,
	low: number,
	high: number,
): number {
	if (!pcm?.length) return time;
	const a = Math.max(0, Math.trunc(low * 50)),
		b = Math.min(Math.floor(pcm.length / 320), Math.trunc(high * 50));
	if (b - a < 2) return time;
	let best = a,
		bestMean = Infinity;
	for (let frame = a; frame < b; frame++) {
		let sum = 0;
		for (let i = frame * 320; i < (frame + 1) * 320; i++) sum += pcm[i]! ** 2;
		if (sum < bestMean) {
			bestMean = sum;
			best = frame;
		}
	}
	return round(best / 50 + 0.01);
}
export interface Phrase {
	text: string;
	start: number;
	end: number;
}
export function phraseWords(phrases: Phrase[], duration: number): Word[] {
	const output: Word[] = [];
	for (const phrase of [...phrases].sort((a, b) => a.start - b.start)) {
		// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
		const text = phrase.text.replace(/[\x00-\x1f\x7f]+/g, " ").trim();
		const parts = text ? text.split(/\s+/) : [];
		let start = Math.max(0, phrase.start),
			end = Math.min(duration, phrase.end);
		if (!parts.length || !Number.isFinite(start) || !Number.isFinite(end)) continue;
		if (output.length) start = Math.max(start, output.at(-1)!.e);
		end = Math.max(end, start + 0.12 * parts.length);
		const total = parts.reduce((sum, part) => sum + [...part].length + 1, 0);
		let at = start;
		for (const part of parts) {
			const step = ((end - start) * ([...part].length + 1)) / total;
			output.push({
				w: [...part].slice(0, 60).join(""),
				s: round(at),
				e: round(at + step),
			});
			at += step;
		}
	}
	return output;
}
export function placeWords(
	heard: Word[],
	local: Word[],
	start: number,
	end: number,
): Word[] {
	const key = (word: Word) => word.w.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "");
	const near = local.filter((word) => start - 1 <= word.s && word.s <= end + 0.5);
	const output = heard.map((word) => ({ ...word }));
	if (!output.length || !near.length) return output;
	const a = output.map(key),
		b = near.map(key),
		fixed = new Map<number, [number, number]>();
	for (const match of matchingBlocks(a, b))
		for (let i = 0; i < match.size; i++)
			if (a[match.a + i])
				fixed.set(match.a + i, [near[match.b + i]!.s, near[match.b + i]!.e]);
	if (fixed.size < Math.max(2, Math.floor(output.length / 5))) return output;
	const anchors = [...fixed.keys()].sort((a, b) => a - b);
	for (const i of anchors) {
		const [s, e] = fixed.get(i)!;
		output[i]!.s = round(s);
		output[i]!.e = round(e);
	}
	for (let index = 0; index < anchors.length - 1; index++) {
		const x = anchors[index]!,
			y = anchors[index + 1]!,
			count = y - x - 1;
		if (count <= 0) continue;
		const low = output[x]!.e,
			high = Math.max(output[y]!.s, output[x]!.e + 0.1 * count),
			step = (high - low) / count;
		for (let j = 0; j < count; j++) {
			output[x + 1 + j]!.s = round(low + j * step);
			output[x + 1 + j]!.e = round(low + (j + 1) * step);
		}
	}
	const first = anchors[0]!,
		last = anchors.at(-1)!;
	for (let j = first - 1; j >= 0; j--) {
		const t = Math.max(start, output[j + 1]!.s - 0.28);
		output[j]!.s = round(t);
		output[j]!.e = round(Math.max(t + 0.05, output[j + 1]!.s));
	}
	for (let j = last + 1; j < output.length; j++) {
		const t = Math.min(end, output[j - 1]!.e);
		output[j]!.s = round(t);
		output[j]!.e = round(Math.min(end, t + 0.28));
	}
	for (let i = 1; i < output.length; i++) {
		output[i]!.s = Math.max(output[i]!.s, output[i - 1]!.s);
		output[i]!.e = Math.max(output[i]!.e, output[i]!.s + 0.05);
	}
	return output;
}
