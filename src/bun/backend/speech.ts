import { dirname, join } from "node:path";
import { z } from "zod";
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
	durations?: number[],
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
		const start = Math.round(Math.max(offset, offset + timestamps[index]!) * 100) / 100;
		const finish =
			Math.round(
				Math.min(end, start + Math.max(0.05, durations?.[index] ?? 0.12)) * 100,
			) / 100;
		if ((startsWord && !punctuation) || !words.length)
			words.push({ w: piece, s: start, e: Math.max(start, finish) });
		else {
			const word = words[words.length - 1]!;
			word.w += piece;
			word.e = Math.max(word.e, finish);
		}
	}
	return words;
}
export class Speech {
	constructor(
		readonly tools: Tools,
		readonly media: Media,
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
	): Promise<Word[]> {
		const modelDir = dirname(this.tools.path(`speech-${language}`));
		const words = [...existing];
		for (let offset = resumeAt; offset < duration; offset += 30) {
			signal.throwIfAborted();
			const length = Math.min(30, duration - offset);
			const wav = join(folder, "speech-chunk.wav");
			await this.media.audio(source, wav, signal, offset, length);
			const args = [
				this.tools.path("sherpa"),
				"--print-args=false",
				"--num-threads=2",
				`--tokens=${join(modelDir, "tokens.txt")}`,
			];
			if (language === "ar")
				args.push(`--nemo-ctc-model=${join(modelDir, "model.int8.onnx")}`);
			else
				args.push(
					"--model-type=nemo_transducer",
					...["encoder", "decoder", "joiner"].map(
						(name) => `--${name}=${join(modelDir, `${name}.int8.onnx`)}`,
					),
				);
			const { stdout } = await run([...args, wav], { signal, timeout: 300000 });
			const result = resultSchema.parse(JSON.parse(stdout.trim()));
			words.push(
				...timedWords(
					result.tokens,
					result.timestamps,
					offset,
					offset + length,
					result.durations,
				),
			);
			onChunk(words, Math.min(duration, offset + 30));
		}
		return words;
	}
}
