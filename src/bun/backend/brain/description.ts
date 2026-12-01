// Adapted from the frozen reference; attribution and MIT terms in NOTICE.
import { z } from "zod";
import prompts from "../../../../assets/reference-prompts.json";
import type { AIClient } from "../ai";
import type { Pick } from "../../../shared/model";
import {
	clipDescriptionSchema,
	type ClipDescriptionRequest,
} from "../../../shared/clip-description";
import { safeText, gameRules, tidy } from "./text";
import { formatPrompt } from "./prompts";
const answerSchema = z.union([
	z.array(z.unknown()).max(100),
	z.record(z.string(), z.unknown()),
]);
const firstItem = (answer: unknown): Record<string, unknown> | undefined => {
	const items = Array.isArray(answer) ? answer : [answer];
	return items.find((item) => item && typeof item === "object" && !Array.isArray(item));
};
const truncate = (text: string, length: number) => [...text].slice(0, length).join("");
export const describeClip = async (
	ai: AIClient,
	raw: ClipDescriptionRequest,
	signal: AbortSignal,
): Promise<Pick> => {
	const input = clipDescriptionSchema.parse(raw);
	const { text, title, uploader, game, mode } = input;
	const said = text
		.replace(/\[[\d.\s:-]+\]/g, " ")
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 8)
		.join(" ");
	const name = said ? `${said}…` : title || "Hand-made clip";
	const blank: Pick = {
		start: 0,
		end: 0,
		score: 0,
		category: "other",
		hook: truncate(name, 80),
		title: truncate(name, 100),
		description: "",
		hashtags: [],
		highlight_words: [],
		reason: "Clipped by hand.",
	};
	const manual = mode === "manual";
	if (text.trim().split(/\s+/).filter(Boolean).length < 4) {
		if (manual) return blank;
		throw new Error(
			"Too few words are spoken in this clip for the AI to write about it. Write the post text yourself.",
		);
	}
	const intro = manual
		? "A streamer's viewer clipped this moment by hand."
		: "Write the post text for this short clip. The person posting it will read it first.";
	const prompt =
		`${intro}\nVideo title: ${safeText(title) || "unknown"}\nChannel: ${safeText(uploader) || "unknown"}\n\nReturn exactly one item describing it, even if the moment is ordinary: never return an empty list. Set start and end to 0.` +
		gameRules(game) +
		formatPrompt(prompts.RULES, {
			min_len: 0,
			max_len: 0,
			transcript: safeText(text, 8000),
			language:
				(safeText(text, 8000).match(/[\u0600-\u06ff]/g)?.length ?? 0) > 40
					? prompts.ARABIC_NOTE
					: "",
		});
	const purpose = manual ? "Hand clip: title and hook" : "Clip: post text";
	try {
		let answer = firstItem(await ai.generate(prompt, answerSchema, purpose, { signal }));
		if ((!answer || !Object.keys(answer).length) && manual)
			answer = firstItem(
				await ai.generate(
					prompt + "\n\nReturn one item. The moment is short; describe what was said.",
					answerSchema,
					purpose,
					{ signal },
				),
			);
		if (!answer || !Object.keys(answer).length) {
			if (manual) return blank;
			throw new Error(
				"The AI answered, but without a usable title or description. Try again.",
			);
		}
		const result = { ...tidy(answer, 0, 1, game), end: 0 };
		if (manual)
			return {
				...result,
				hook: result.hook || blank.hook,
				title: result.title || blank.title,
				reason: blank.reason,
			};
		if (!result.title && !result.description)
			throw new Error(
				"The AI answered, but without a usable title or description. Try again.",
			);
		return result;
	} catch (error) {
		signal.throwIfAborted();
		if (manual) return blank;
		throw error;
	}
};
