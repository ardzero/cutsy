// Adapted from reference studio/brain.py. Copyright (c) 2026 reference contributors. MIT.
import { z } from "zod";
import prompts from "../../../../assets/reference-prompts.json";
import type { AIClient } from "../ai";
import type { Word } from "../../../shared/model";
import { formatPrompt } from "./prompts";
import { safeText, hookText } from "./text";
import { makeLines, number } from "./signals";
import { phraseWords, placeWords, quiet } from "./alignment";
import { cleanCaptions } from "../brain";
export class NoSpeech extends Error {}
const phraseSchema = z.object({
	text: z.string().max(2000),
	start: z.number(),
	end: z.number(),
});
const listenSchema = z.object({
	start: z.number(),
	end: z.number(),
	language: z.string().max(30).optional(),
	spoken: z.string().max(30).optional(),
	phrases: z.array(phraseSchema).max(2000),
	hook: z.string().max(500).optional(),
	payoff: z.string().max(1000),
	payoff_end: z.number(),
});
export interface ListenOptions {
	audio: { data: string; mime: string };
	pcm: Int16Array | null;
	duration: number;
	start: number;
	end: number;
	minLength: number;
	maxLength: number;
	local?: Word[];
	near?: boolean;
	title?: string;
	why?: string;
	hook?: string;
	spoken?: string;
	heading?: boolean;
	retime?: (language: string) => Promise<Word[]>;
	signal: AbortSignal;
	jobId: string;
}
export async function listen(
	ai: AIClient,
	options: ListenOptions,
): Promise<{ start: number; end: number; lang: string; words: Word[]; hook: string }> {
	if (!(await ai.canHear()))
		throw new Error("The AI service in use can't listen to audio.");
	const {
		audio,
		pcm,
		duration,
		start: a,
		end: b,
		minLength,
		maxLength,
		signal,
		jobId,
	} = options;
	const local = options.local ?? [],
		lines = makeLines(local),
		heading = options.heading !== false;
	const prompt = formatPrompt(prompts.LISTEN, {
		dur: duration,
		a,
		b,
		why: options.why ? ` Why it was picked: ${safeText(options.why, 200)}` : "",
		cut: formatPrompt(options.near ? prompts.CUT_NEAR : prompts.CUT_FREE, {
			mn: minLength,
			mx: maxLength,
		}),
		title: options.title
			? `\nVideo title, for names and context: ${safeText(options.title)}`
			: "",
		hook:
			options.hook && heading
				? `\nThe heading written earlier: "${safeText(options.hook, 80)}". Keep it only if it fits this cut, is catchy and is in the same language as the captions; otherwise write a better one.`
				: !heading
					? "\nThis clip has no heading: skip step 5 and leave hook empty."
					: "",
		transcript: lines.length
			? "\nA simpler speech model's transcript of this audio: [start-end seconds] text. Its timings are exact, its words not always. Take start and end from these marks: start = the start of the line the clip begins with, end = the end of the last line it keeps.\n<transcript>\n" +
				lines
					.map(
						(line) =>
							`[${line.s.toFixed(1)}-${line.e.toFixed(1)}] ${safeText(line.text, 400)}`,
					)
					.join("\n") +
				"\n</transcript>"
			: "",
	});
	const output = await ai.generate(prompt, listenSchema, "Clip: listening for captions", {
		audio,
		temperature: 0.15,
		signal,
		jobId,
	});
	let words = phraseWords(output.phrases, duration);
	if (words.length < 2) throw new NoSpeech("The AI heard nobody talking in this clip.");
	let start = Math.max(0, number(output.start, a)),
		end = Math.min(duration, number(output.end, b));
	if (lines.length) {
		const starts = lines
				.map((line) => line.s)
				.filter((value) => Math.abs(value - start) <= 1.5),
			ends = lines.map((line) => line.e).filter((value) => Math.abs(value - end) <= 1.5);
		if (starts.length) start = nearest(starts, start);
		if (ends.length) end = nearest(ends, end);
	}
	const payoff = number(output.payoff_end, -1);
	if (
		!options.near &&
		lines.length &&
		start < payoff &&
		payoff <= duration &&
		payoff > end
	) {
		const ends = lines.map((line) => line.e).filter((value) => value >= payoff - 0.3);
		end = ends.length ? Math.min(...ends) : payoff;
		if (end - start > maxLength) {
			const later = lines
				.map((line) => line.s)
				.filter((value) => end - maxLength <= value);
			start = later.length ? Math.min(...later) : end - maxLength;
		}
	}
	const keep = Math.min(10, (b - a) * 0.25);
	if (options.near) {
		start = Math.min(Math.max(start, a - 4), a + 4);
		end = Math.min(Math.max(end, b - 4), b + 4);
	}
	if (0 <= start && start < end && end <= duration && end - start > maxLength + 1)
		start = end - maxLength;
	if (
		!(0 <= start && start < end && end <= duration) ||
		!(minLength - 1 <= end - start && end - start <= maxLength + 1) ||
		Math.min(end, b) - Math.max(start, a) < keep
	) {
		start = a;
		end = b;
	}
	const cleanLanguage = (value: string | undefined) =>
		(value ?? "")
			.toLowerCase()
			.replace(/[^a-z-]/g, "")
			.slice(0, 8);
	const language =
		cleanLanguage(output.spoken) ||
		cleanLanguage(output.language) ||
		cleanLanguage(options.spoken);
	let timing = local,
		own: Word[] | undefined;
	if (options.retime && language && !language.startsWith("en")) {
		try {
			const exact = await options.retime(language.split("-")[0]!);
			if (exact.length && /^(hi|ur)/.test(language))
				own = await cleanCaptions(
					ai,
					exact,
					options.title ?? "",
					signal,
					jobId,
					language,
				);
			else if (exact.length) timing = exact;
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof Error && error.name === "AbortError") throw error;
		}
	}
	words = own ?? placeWords(words, timing, 0, duration);
	const inside = words.filter((word) => start - 0.4 <= word.s && word.s < end);
	if (inside.length) {
		start = quiet(
			pcm,
			start,
			Math.max(0, Math.min(start, inside[0]!.s) - 0.35),
			Math.min(inside[0]!.s, start + 0.15),
		);
		end = quiet(
			pcm,
			end,
			Math.max(end - 0.1, inside.at(-1)!.e),
			Math.min(duration, Math.max(end, inside.at(-1)!.e) + 0.45),
		);
	}
	const hook = heading && typeof output.hook === "string" ? hookText(output.hook) : "";
	const count = hook ? hook.split(/\s+/).length : 0;
	return {
		start: round(Math.max(0, start)),
		end: round(Math.min(duration, end)),
		lang: language,
		words: words.filter((word) => start - 0.2 <= word.s && word.s < end),
		hook: count >= 2 && count <= 10 ? hook : "",
	};
}
function nearest(values: number[], target: number) {
	return values.reduce((best, value) =>
		Math.abs(value - target) < Math.abs(best - target) ? value : best,
	);
}
function round(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100;
}
