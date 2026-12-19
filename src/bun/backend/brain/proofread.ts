// Adapted from the frozen reference; attribution and MIT terms in NOTICE.
import { z } from "zod";
import prompts from "../../../../assets/reference-prompts.json";
import type { AIClient } from "../ai";
import type { Word } from "../../../shared/model";
import { formatPrompt } from "./prompts";
import { safeText, sequenceRatio } from "./text";
const numbers = new Set(prompts.NUMBER_WORDS.split(" "));
const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}_']/gu, "");
const like = (a: string, b: string) =>
	Boolean(key(a)) && Boolean(key(b)) && sequenceRatio(key(a), key(b)) >= 0.5;
export async function fixHeard(
	ai: AIClient,
	words: Word[],
	talk: string,
	title: string,
	context: { signal: AbortSignal; jobId: string },
): Promise<Word[]> {
	if (words.length < 3) return words;
	const prompt = formatPrompt(prompts.FIX_HEARD, {
		title: title ? `Video title: ${safeText(title)}` : "",
		talk: safeText(talk, 3000) || "(none)",
		passage: safeText(words.map((word) => word.w).join(" "), 4000),
		n: words.length,
		words: words.map((word, i) => `${i}: ${safeText(word.w, 60)}`).join("\n"),
	});
	const output = await ai.generate(
		prompt,
		z.array(z.string().max(500)).max(20000),
		"Clip: proofreading the captions",
		{ ...context, temperature: 0 },
	);
	if (output.length !== words.length) return words;
	return applyProofread(words, output);
}
export function applyProofread(words: Word[], output: string[]): Word[] {
	const slots: string[] = [];
	let changed = 0,
		joined = false;
	for (let i = 0; i < words.length; i++) {
		const old = words[i]!.w;
		// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
		const next = [...output[i]!.replace(/[\x00-\x1f\x7f]+/g, " ").trim()]
			.slice(0, 60)
			.join("");
		if (next && (next === old || key(next) === key(old))) {
			slots.push(next);
			joined = false;
			continue;
		}
		if (!next) {
			const previous = slots.at(-1) ?? "",
				following = words[i + 1]?.w ?? "";
			if (
				key(old) &&
				(joined ||
					key(previous).includes(key(old)) ||
					key(old) === key(following) ||
					key(old) === key(words[i - 1]?.w ?? ""))
			) {
				slots.push("");
				changed++;
			} else slots.push(old);
			joined = false;
			continue;
		}
		const parts = next.split(/\s+/);
		const isNumber = numbers.has(key(old)) && /\p{Nd}/u.test(next);
		if (
			parts.length <= 3 &&
			[...next].length <= 40 &&
			(isNumber || parts.some((part) => like(part, old)))
		) {
			slots.push(next);
			changed++;
			joined = true;
		} else {
			slots.push(old);
			joined = false;
		}
	}
	if (changed > Math.max(3, words.length * 0.35)) return words;
	const fixed: Word[] = [];
	for (let i = 0; i < words.length; i++) {
		const word = words[i]!,
			text = slots[i]!;
		if (!text) {
			if (fixed.length) fixed.at(-1)!.e = Math.max(fixed.at(-1)!.e, word.e);
			continue;
		}
		const parts = text.split(/\s+/);
		if (parts.length === 1) {
			fixed.push({ ...word, w: text });
			continue;
		}
		const span = Math.max(word.e - word.s, 0.08 * parts.length);
		const total = parts.reduce((sum, part) => sum + [...part].length + 1, 0);
		let at = word.s;
		for (const part of parts) {
			const step = (span * ([...part].length + 1)) / total;
			fixed.push({
				...word,
				w: part,
				s: Math.round((at + Number.EPSILON) * 100) / 100,
				e: Math.round((at + step + Number.EPSILON) * 100) / 100,
			});
			at += step;
		}
	}
	return fixed.length ? fixed : words;
}
