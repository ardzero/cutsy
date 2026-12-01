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
		const modelDir = dirname(this.tools.path(`speech-${language}`));
		const words = [...existing];
		const analysis = await this.media.speechFrames(
			source,
			signal,
			startAt,
			endAt - startAt,
		);
		for (const [a, b] of quietChunks(analysis.frames, analysis.samples)) {
			if (startAt + b / 16000 <= resumeAt) continue;
			const offset = Math.max(startAt + a / 16000, resumeAt);
			signal.throwIfAborted();
			const boundary = Math.min(endAt, startAt + b / 16000);
			const length = boundary - offset;
			if (length <= 0) continue;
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
			const { stdout } = await run([...args, wav], { signal, timeout: 300000 });
			const result = resultSchema.parse(JSON.parse(stdout.trim()));
			words.push(
				...timedWords(result.tokens, result.timestamps, offset, offset + length),
			);
			onChunk(words, Math.min(duration, boundary));
		}
		return words;
	}
}
