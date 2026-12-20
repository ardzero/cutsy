// Adapted from the frozen reference; attribution and MIT terms in NOTICE.
import { z } from "zod";
import { wordSchema } from "../../../shared/model";
import type { Word } from "../../../shared/model";
import type { AIClient } from "../ai";
import { AIError, abortableDelay } from "./helpers";
const responseSchema = z.object({
	steps: z
		.array(
			z.object({
				content: z
					.array(
						z.object({
							annotations: z.array(z.record(z.string(), z.unknown())).default([]),
						}),
					)
					.default([]),
			}),
		)
		.default([]),
	usage: z
		.object({
			total_input_tokens: z.number().nonnegative().default(0),
			total_output_tokens: z.number().nonnegative().default(0),
			total_thought_tokens: z.number().nonnegative().default(0),
		})
		.default({ total_input_tokens: 0, total_output_tokens: 0, total_thought_tokens: 0 }),
});
const seconds = (value: unknown) =>
	Math.round(Number(String(value ?? 0).replace(/s+$/, "")) * 100) / 100;
export const parseWordTimes = (value: unknown) => {
	const data = responseSchema.parse(value);
	const words: Word[] = [];
	for (const step of data.steps)
		for (const part of step.content)
			for (const annotation of part.annotations) {
				if (annotation.type !== "word_info" || !String(annotation.text ?? "").trim())
					continue;
				words.push(
					wordSchema.parse({
						w: [
							...String(annotation.text)
								// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
								.replace(/[\x00-\x1f\x7f]+/g, " ")
								.trim(),
						]
							.slice(0, 60)
							.join(""),
						s: seconds(annotation.start_offset),
						e: seconds(annotation.end_offset),
					}),
				);
			}
	return {
		words,
		input: data.usage.total_input_tokens,
		output: data.usage.total_output_tokens + data.usage.total_thought_tokens,
	};
};
export class WordTiming {
	private offUntil = 0;
	constructor(readonly ai: AIClient) {}
	async run(
		audio: { data: string; mime: string },
		language: string,
		context: { signal: AbortSignal; jobId: string },
	): Promise<Word[]> {
		const model = process.env.CUTSY_AI_TIMING_MODEL?.trim();
		if (!model || !(await this.ai.canHear()))
			throw new Error("No word-timing model is set up.");
		if (Date.now() < this.offUntil)
			throw new Error("The word-timing model's daily limit is used up.");
		const transcription: Record<string, unknown> = {
			mode: { type: "verbatim", timestamp_granularities: ["word"] },
		};
		if (/^[a-z]{2,3}(-[A-Za-z]{2})?$/.test(language))
			transcription.language_codes = [language];
		const body = {
			model: `models/${model.replace(/^models\//, "")}`,
			generation_config: { transcription_config: transcription },
			input: [{ type: "audio", data: audio.data, mime_type: audio.mime }],
		};
		let last: unknown;
		for (let attempt = 0; attempt < 3; attempt++) {
			context.signal.throwIfAborted();
			try {
				const data = await this.ai.request(
					"",
					body,
					context.signal,
					"POST",
					"interactions",
				);
				const result = parseWordTimes(data);
				this.ai.store.usage(
					result.input,
					result.output,
					"gemini",
					model,
					"Clip: timing the words",
					context.jobId,
				);
				return result.words;
			} catch (error) {
				context.signal.throwIfAborted();
				last = error;
				if (
					error instanceof AIError &&
					error.status === 429 &&
					(error.daily || /per day/i.test(error.message))
				) {
					this.offUntil = Date.now() + 3600000;
					throw new Error("The word-timing model's daily limit is used up.");
				}
				const retry =
					error instanceof AIError
						? error.status === 429 || error.status >= 500
						: /timed out|timeout|connect/i.test(
								error instanceof Error ? error.message : String(error),
							);
				if (!retry) throw error;
				if (attempt < 2) await abortableDelay(3000 * (attempt + 1), context.signal);
			}
		}
		throw new Error(
			`The word-timing model did not answer: ${last instanceof Error ? last.message : String(last)}`,
		);
	}
}
