// Adapted from reference studio/brain.py, Copyright (c) 2026 reference contributors. MIT.
import type { Word } from "../../../shared/model";
export interface CaptionLine {
	s: number;
	e: number;
	text: string;
	loud: boolean;
	chat: boolean;
}
export function loudZscore(db: number[]): number[] {
	if (db.length < 5) return db.map(() => 0);
	const sorted = [...db].sort((a, b) => a - b);
	const middle = Math.floor(db.length / 2);
	const median =
		db.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
	const mean = db.reduce((sum, v) => sum + v, 0) / db.length;
	const deviation = Math.sqrt(
		db.reduce((sum, v) => sum + (v - mean) ** 2, 0) / db.length,
	);
	return db.map((v) => (v - median) / (deviation + 1e-6));
}
export function makeLines(
	words: Word[],
	loud: number[] = [],
	chat?: (start: number, end: number) => boolean,
): CaptionLine[] {
	const lines: CaptionLine[] = [];
	let current: Word[] = [];
	function flush() {
		if (!current.length) return;
		const s = current[0]!.s,
			e = current.at(-1)!.e;
		lines.push({
			s,
			e,
			text: current.map((word) => word.w).join(" "),
			loud: loud.slice(Math.trunc(s), Math.trunc(e) + 1).some((v) => v > 1.5),
			chat: Boolean(chat?.(s, e)),
		});
		current = [];
	}
	for (const word of words) {
		const previous = current.at(-1);
		if (
			previous &&
			(word.s - previous.e > 0.7 ||
				word.s - current[0]!.s > 10 ||
				(/[.?!]$/.test(previous.w) && current.length >= 4))
		)
			flush();
		current.push(word);
	}
	flush();
	return lines;
}
export function sentenceEnds(words: Word[]): number[] {
	const punctuated =
		words.filter((word) => /[.?!।؟]$/.test(word.w)).length >=
		Math.max(2, Math.floor(words.length / 80));
	return words
		.filter(
			(word, i) =>
				(punctuated && /[.?!।؟]$/.test(word.w)) ||
				(words[i + 1] ? words[i + 1]!.s - word.e : 9) >= (punctuated ? 1 : 0.5),
		)
		.map((word) => word.e);
}
export function snapTimes(
	clip: Record<string, unknown>,
	lines: CaptionLine[],
	words: Word[],
	minLength: number,
	maxLength: number,
	duration: number,
): [number, number] {
	let start = number(clip.start, -1),
		end = number(clip.end, -1);
	if (start < 0 || end <= start) return [0, 0];
	const starts = lines.map((line) => line.s).filter((s) => Math.abs(s - start) <= 4);
	if (starts.length) start = nearest(starts, start);
	function shorten() {
		const later = lines
			.map((line) => line.s)
			.filter((s) => end - maxLength <= s && s <= end - maxLength + 8);
		start = later.length ? Math.min(...later) : end - maxLength;
	}
	if (end - start > maxLength) shorten();
	const low = start + minLength,
		high = Math.min(start + maxLength, duration);
	const stops = sentenceEnds(words).filter((end) => low <= end && end <= high);
	if (stops.length) {
		const after = stops.filter((stop) => stop >= end - 1);
		end = after.length && after[0]! - end <= 12 ? after[0]! : nearest(stops, end);
	} else {
		const ends = words
			.map((word) => word.e)
			.filter((stop) => low <= stop && stop <= high && Math.abs(stop - end) <= 4);
		if (ends.length) end = nearest(ends, end);
	}
	end = Math.min(Math.max(end, start + minLength), duration);
	if (end - start > maxLength) shorten();
	const next = words.find((word) => word.s > end - 0.01)?.s;
	const tail =
		next === undefined ? 0.35 : Math.min(0.35, Math.max(0.08, next - end - 0.05));
	return [round(Math.max(0, start - 0.15)), round(Math.min(duration, end + tail))];
}
export function number(value: unknown, fallback = 0): number {
	if (value === null || value === undefined || typeof value === "object" || value === "")
		return fallback;
	const result = Number(value);
	return Number.isFinite(result) ? result : fallback;
}
function nearest(values: number[], target: number): number {
	return values.reduce((best, value) =>
		Math.abs(value - target) < Math.abs(best - target) ? value : best,
	);
}
function round(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100;
}
