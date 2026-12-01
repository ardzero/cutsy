import type { Options, Word, Pick } from "../../../shared/model";

export function sourceRange(options: Options, duration: number) {
	const start = Math.trunc((options.rangeStart ?? 0) * 16000) / 16000;
	const end = Math.min(
		duration,
		Math.trunc((options.rangeEnd ?? duration) * 16000) / 16000,
	);
	if (
		!Number.isFinite(duration) ||
		!Number.isFinite(start) ||
		!Number.isFinite(end) ||
		end <= start
	)
		throw new Error(
			"The chosen part contains no video. Choose a start before the video ends.",
		);
	return { start, end, duration: end - start };
}
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function relativeWords(words: Word[], start: number, end: number): Word[] {
	return words
		.filter((word) => start <= word.s && word.s < end)
		.map((word) => ({ ...word, s: round(word.s - start), e: round(word.e - start) }));
}
export function absolutePick(pick: Pick, start: number): Pick {
	return { ...pick, start: round(pick.start + start), end: round(pick.end + start) };
}
