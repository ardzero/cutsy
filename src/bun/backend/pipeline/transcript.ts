import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { wordSchema, type Job, type Clip, type Word } from "../../../shared/model";
import type { Store } from "../store";
import type { Media } from "../media";
import type { Speech } from "../speech";
import type { Tools } from "../tools";
import { sourceRange } from "./range";
import { covers, isYoutube } from "../media/captions";

type Progress = (
	job: Job,
	stage: string,
	progress: number,
	checkpoint?: Record<string, unknown>,
) => void;
/** Transcript sources, caption borrowing and durable speech checkpoints. */
export class TranscriptSource {
	private english = new Map<string, Promise<Word[]>>();
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		readonly media: Media,
		readonly speech: Speech,
		readonly update: Progress,
	) {}
	async load(
		job: Job,
		source: string,
		folder: string,
		duration: number,
		signal: AbortSignal,
	): Promise<Word[]> {
		const range = sourceRange(job.options, duration);
		const transcriptPath = join(folder, "words.json");
		let words: Word[] = [];
		if (existsSync(transcriptPath))
			words = z.array(wordSchema).parse(await Bun.file(transcriptPath).json());
		if (
			!job.checkpoint.transcribed &&
			job.kind === "url" &&
			isYoutube(job.source) &&
			!job.options.force &&
			this.store.get("youtubeTranscript", true)
		) {
			try {
				const cached = join(folder, "youtube-words.json");
				const borrowed = existsSync(cached)
					? z
							.object({ words: z.array(wordSchema), language: z.string() })
							.parse(await Bun.file(cached).json())
					: await this.media.youtubeWords(job.source, signal);
				signal.throwIfAborted();
				if (borrowed && !existsSync(cached)) {
					await Bun.write(cached, JSON.stringify(borrowed));
					signal.throwIfAborted();
				}
				if (borrowed && covers(borrowed.words, range.start, range.end)) {
					words = [
						...this.store
							.get<Word[]>(`internal.transcript.${job.id}`, [])
							.filter((word) => word.s < range.start),
						...borrowed.words.filter(
							(word) => range.start <= word.s && word.s < range.end,
						),
					];
					this.store.set(`internal.transcript.${job.id}`, words);
					await Bun.write(transcriptPath, JSON.stringify(words));
					this.update(job, "Finding moments", 55, {
						transcribed: true,
						transcriptFrom: "youtube",
						spokenLanguage: borrowed.language,
					});
				}
			} catch (error) {
				signal.throwIfAborted();
				if (error instanceof Error && error.name === "AbortError") throw error;
			}
		}

		if (!job.checkpoint.transcribed) {
			const resume = Number(job.checkpoint.speechOffset ?? 0);
			words = await this.speech.transcribe(
				source,
				folder,
				duration,
				job.options.language,
				signal,
				(chunk, offset) => {
					// A chunk checkpoint and its transcript commit together before recovery can skip it.
					this.store.db.transaction(() => {
						this.store.set(`internal.transcript.${job.id}`, chunk);
						this.update(
							job,
							"Transcribing locally",
							20 + ((offset - range.start) / range.duration) * 35,
							{
								speechOffset: offset,
							},
						);
					})();
				},
				this.store.get(`internal.transcript.${job.id}`, words),
				resume,
				range.start,
				range.end,
			);
			this.store.set(`internal.transcript.${job.id}`, words);
			await Bun.write(transcriptPath, JSON.stringify(words));
			this.update(job, "Finding moments", 55, {
				transcribed: true,
				transcriptFrom: "own",
				spokenLanguage: job.options.language,
			});
		}
		if (!words.length && duration <= 1200)
			throw new Error("No speech was found. Try another video or make a manual clip.");
		return words;
	}
	async englishPart(
		job: Job,
		clip: Clip,
		folder: string,
		signal: AbortSignal,
	): Promise<Word[] | null> {
		if (job.kind !== "url" || !isYoutube(job.source)) return null;
		const path = join(folder, "words_en.json");
		let english: Word[];
		if (existsSync(path))
			english = z.array(wordSchema).parse(await Bun.file(path).json());
		else {
			let pending = this.english.get(job.id);
			if (!pending) {
				pending = (async () => {
					let result: Word[];
					try {
						result =
							(await this.media.youtubeWords(job.source, signal, true))?.words ?? [];
						signal.throwIfAborted();
					} catch (error) {
						signal.throwIfAborted();
						if (error instanceof Error && error.name === "AbortError") throw error;
						result = [];
					}
					await Bun.write(path, JSON.stringify(result));
					signal.throwIfAborted();
					return result;
				})();
				this.english.set(job.id, pending);
			}
			english = await pending;
			signal.throwIfAborted();
		}
		return english.filter(
			(word) => clip.start - 0.5 <= word.s && word.s <= clip.end + 0.5,
		);
	}
	async exactYoutubeClip(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		signal: AbortSignal,
	): Promise<void> {
		if (
			job.checkpoint.transcriptFrom !== "youtube" ||
			clip.heard ||
			clip.style.captions === false ||
			clip.style.look?.cap.show === false ||
			clip.revision > 1
		)
			return;
		const language = String(job.checkpoint.spokenLanguage ?? job.options.language)
			.toLowerCase()
			.split("-")[0]!;
		if (!["en", "ar"].includes(language)) return;
		try {
			this.tools.path(`speech-${language}`);
		} catch {
			return;
		}
		const range = sourceRange(job.options, Number(job.checkpoint.duration));
		const offset = source === clip.retainedSource?.path ? clip.retainedSource.start : 0;
		const start = Math.max(range.start, offset, clip.start - 1.5),
			end = Math.min(
				range.end,
				offset ? clip.retainedSource!.end : Infinity,
				clip.end + 1.5,
			);
		const part = join(folder, `${clip.id}-exact`);
		mkdirSync(part, { recursive: true });
		try {
			const wav = join(part, "source.wav");
			await this.media.audio(source, wav, signal, start - offset, end - start);
			const local = await this.speech.transcribe(
				wav,
				part,
				end - start,
				language,
				signal,
				() => {},
			);
			if (local.length >= 3)
				clip.words = local.map((word) => ({
					...word,
					s: Math.round((word.s + start) * 100) / 100,
					e: Math.round((word.e + start) * 100) / 100,
				}));
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof Error && error.name === "AbortError") throw error;
		}
	}
}
