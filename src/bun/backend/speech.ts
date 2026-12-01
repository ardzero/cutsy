import { dirname, join } from "node:path";
import { z } from "zod";
import { quietChunks } from "./speech/chunks";
import { run } from "./process";
import type { Media } from "./media";
import type { Tools } from "./tools";
import type { Word } from "../../shared/model";
const resultSchema = z.object({
	text: z.string(),
	tokens: z.array(z.string()),
	timestamps: z.array(z.number()),
	durations: z.array(z.number()).optional(),
});
export function timedWords(
	tokens: string[],
	timestamps: number[],
	offset: number,
	end: number,
): Word[] {
	if (tokens.length !== timestamps.length)
		throw new Error("Speech model returned mismatched token timestamps");
	const words: Word[] = [];
	let gap = false;
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index]!.replace(/[ً-ْٰـ]/g, "");
		const piece = token.replaceAll("▁", " ").trim();
		if (!piece) {
			gap = true;
			continue;
		}
		const punctuation = !/[\p{L}\p{N}]/u.test(piece);
		const startsWord = token.startsWith(" ") || token.startsWith("▁") || gap;
		gap = false;
		const start = Math.round((offset + timestamps[index]!) * 100) / 100;
		const finish = Math.round((offset + timestamps[index]! + 0.12) * 100) / 100;
		if ((startsWord && !punctuation) || !words.length)
			words.push({ w: piece, s: start, e: finish });
		else {
			const word = words[words.length - 1]!;
			word.w += piece;
			word.e = finish;
		}
	}
	if (words.length)
		words[words.length - 1]!.e = Math.min(
			words[words.length - 1]!.e,
			Math.round(end * 100) / 100,
		);
	return words;
}
export class Speech {
	constructor(
		readonly tools: Tools,
		readonly media: Media,
		readonly runner: typeof run = run,
	) {}
	async transcribe(
		source: string,
		folder: string,
		duration: number,
		language: string,
		signal: AbortSignal,
		onChunk: (words: Word[], progress: number) => void,
		existing: Word[] = [],
		resumeAt = 0,
		startAt = 0,
		endAt = duration,
	): Promise<Word[]> {
		const spoken = ["en", "ar"].includes(language) ? language : "en";
		signal.throwIfAborted();
		const words = [...existing];
		const analysis = await this.media.speechFrames(
			source,
			signal,
			startAt,
			endAt - startAt,
		);
		signal.throwIfAborted();
		for (const [a, b] of quietChunks(analysis.frames, analysis.samples)) {
			if (startAt + b / 16000 <= resumeAt) continue;
			const offset = Math.max(startAt + a / 16000, resumeAt);
			signal.throwIfAborted();
			const boundary = Math.min(endAt, startAt + b / 16000);
			const length = boundary - offset;
			if (length <= 0) continue;
			const firstFrame = Math.floor((offset - startAt) / 0.05);
			const lastFrame = Math.min(
				analysis.frames.length,
				Math.ceil((boundary - startAt) / 0.05),
			);
			const levels = analysis.frames.slice(firstFrame, lastFrame);
			const rms = Math.sqrt(
				levels.reduce((sum, value) => sum + value * value, 0) /
					Math.max(1, levels.length),
			);
			if (length < 0.3 || rms < 0.003) {
				onChunk(words, Math.min(duration, boundary));
				continue;
			}
			const releaseModel = this.tools.use?.(`speech-${spoken}`);
			const releaseRecognizer = (() => {
				try {
					return this.tools.use?.("sherpa");
				} catch (error) {
					releaseModel?.();
					throw error;
				}
			})();
			try {
				const modelDir = dirname(this.tools.path(`speech-${spoken}`));
				const wav = join(folder, "speech-chunk.wav");
				await this.media.audio(source, wav, signal, offset, length);
				const args = [
					this.tools.path("sherpa"),
					"--print-args=false",
					"--num-threads=2",
					`--tokens=${join(modelDir, "tokens.txt")}`,
				];
				args.push(
					"--model-type=nemo_transducer",
					...["encoder", "decoder", "joiner"].map(
						(name) => `--${name}=${join(modelDir, `${name}.int8.onnx`)}`,
					),
				);
				const { stdout } = await this.runner([...args, wav], { signal, timeout: 300000 });
				const result = resultSchema.parse(JSON.parse(stdout.trim()));
				words.push(
					...timedWords(result.tokens, result.timestamps, offset, offset + length),
				);
				onChunk(words, Math.min(duration, boundary));
			} finally {
				releaseRecognizer?.();
				releaseModel?.();
			}
		}
		signal.throwIfAborted();
		return finishWords(words);
	}
}

/** Final transcript policy: repeated model tokens collapse and pauses stay pauses. */
export const finishWords = (input: Word[]): Word[] => {
	const words: Word[] = [];
	for (const word of input) {
		const previous = words.at(-1);
		if (previous?.w === word.w && previous.s === word.s) continue;
		words.push({ ...word });
	}
	return words.map((word, index) => {
		const next = words[index + 1]?.s ?? word.e + 0.4;
		return {
			...word,
			e:
				Math.round(
					Math.max(word.s + 0.08, Math.min(next, Math.max(word.e, word.s + 0.6))) * 100,
				) / 100,
		};
	});
};
