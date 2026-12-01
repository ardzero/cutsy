import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { wordSchema, type Job, type Clip, type Word } from "../../shared/model";
import { Store } from "./store";
import { AIClient } from "./ai";
import { Media } from "./media";
import { Speech } from "./speech";
import { Renderer, wordsInRange } from "./render";
import { englishCaptions, translateCaptions } from "./brain/translation";
import { covers, isYoutube } from "./media/captions";
import { listen, NoSpeech } from "./brain/listen";
import { fixHeard } from "./brain/proofread";
import { findClips } from "./brain";
import type { Tools } from "./tools";

export class Pipeline {
	readonly ai: AIClient;
	readonly media: Media;
	readonly speech: Speech;
	readonly renderer: Renderer;
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		ai?: AIClient,
	) {
		this.ai = ai ?? new AIClient(store);
		this.media = new Media(tools);
		this.speech = new Speech(tools, this.media);
		this.renderer = new Renderer(tools);
	}
	private update(
		job: Job,
		stage: string,
		progress: number,
		checkpoint: Record<string, unknown> = {},
	) {
		if (this.store.job(job.id)?.state === "cancelled")
			throw new DOMException("Job cancelled", "AbortError");
		job.stage = stage;
		job.progress = progress;
		job.checkpoint = { ...job.checkpoint, ...checkpoint };
		this.store.patchJob(job.id, { stage, progress, checkpoint: job.checkpoint });
	}
	private async source(job: Job, folder: string, signal: AbortSignal): Promise<string> {
		const cached = job.checkpoint.source;
		if (typeof cached === "string" && existsSync(cached)) return cached;
		if (job.kind === "file") {
			if (!existsSync(job.source))
				throw new Error(
					"The imported video is no longer available. Reconnect its drive or import it again.",
				);
			return job.source;
		}
		this.update(job, "Downloading video", 1);
		const metadata = await this.media.metadata(job.source, signal);
		job.title = metadata.title;
		this.store.patchJob(job.id, {
			title: job.title,
			checkpoint: { ...job.checkpoint, uploader: metadata.uploader },
		});
		job.checkpoint.uploader = metadata.uploader;
		return this.media.download(job.source, folder, signal, (p) =>
			this.update(job, "Downloading video", p * 0.18),
		);
	}
	private async englishPart(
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
			try {
				english = (await this.media.youtubeWords(job.source, signal, true))?.words ?? [];
			} catch (error) {
				signal.throwIfAborted();
				if (error instanceof Error && error.name === "AbortError") throw error;
				english = [];
			}
			await Bun.write(path, JSON.stringify(english));
		}
		return english.filter(
			(word) => clip.start - 0.5 <= word.s && word.s <= clip.end + 0.5,
		);
	}
	private async exactYoutubeClip(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		signal: AbortSignal,
	): Promise<void> {
		if (
			job.checkpoint.transcriptFrom !== "youtube" ||
			clip.heard ||
			clip.style.captions === false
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
		const start = Math.max(0, clip.start - 1.5),
			end = Math.min(Number(job.checkpoint.duration), clip.end + 1.5);
		const part = join(folder, `${clip.id}-exact`);
		mkdirSync(part, { recursive: true });
		try {
			const wav = join(part, "source.wav");
			await this.media.audio(source, wav, signal, start, end - start);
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

	private async hearClip(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		words: Word[],
		signal: AbortSignal,
	): Promise<boolean> {
		if (clip.heard || !this.store.get("listen", true) || !(await this.ai.canHear()))
			return true;
		const start = Math.max(0, clip.start - 8),
			end = Math.min(Number(job.checkpoint.duration), clip.end + 20);
		if (end - start < 3 || end - start > 240) return true;
		const soundFolder = join(folder, `${clip.id}-listening`);
		mkdirSync(soundFolder, { recursive: true });
		try {
			const sound = await this.media.clipSound(source, soundFolder, start, end, signal);
			let local: Word[];
			try {
				local = await this.speech.transcribe(
					sound.wav,
					soundFolder,
					end - start,
					job.options.language,
					signal,
					() => {},
				);
			} catch (error) {
				signal.throwIfAborted();
				if (error instanceof Error && error.name === "AbortError") throw error;
				local = words
					.filter((word) => start <= word.s && word.s <= end)
					.map((word) => ({ ...word, s: word.s - start, e: word.e - start }));
			}
			const got = await listen(this.ai, {
				...sound,
				duration: end - start,
				start: clip.start - start,
				end: clip.end - start,
				minLength: job.options.minLength,
				maxLength: job.options.maxLength,
				local,
				title: job.title,
				why: clip.reason,
				hook: clip.hook,
				spoken: String(job.checkpoint.spokenLanguage ?? job.options.language),
				heading: clip.style.hook,
				signal,
				jobId: job.id,
			});
			clip.start = Math.round((start + got.start) * 100) / 100;
			clip.end = Math.round((start + got.end) * 100) / 100;
			clip.words = got.words.map((word) => ({
				...word,
				s: Math.round((word.s + start) * 100) / 100,
				e: Math.round((word.e + start) * 100) / 100,
			}));
			if (got.hook && clip.style.hook) clip.hook = got.hook;
			clip.heard = {
				start: clip.start,
				end: clip.end,
				lang: got.lang,
				words: clip.words,
				raw: clip.style.captions === false,
			};
			this.store.saveClip(clip);
			return true;
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof Error && error.name === "AbortError") throw error;
			if (error instanceof NoSpeech) {
				clip.state = "dropped";
				clip.error = error.message;
				this.store.saveClip(clip);
				this.store.event("A clip was left out", "Nobody talks in this clip.");
				return false;
			}
			this.store.event(
				"Clip audio unavailable",
				error instanceof Error ? error.message : String(error),
			);
			return true;
		}
	}

	async execute(job: Job, signal: AbortSignal): Promise<void> {
		const folder = join(this.store.root, "jobs", job.id);
		mkdirSync(folder, { recursive: true });
		if (job.kind === "render") {
			const clip = this.store.clip(String(job.checkpoint.clipId));
			if (!clip) throw new Error("Clip is missing");
			const parent = this.store.job(clip.jobId);
			if (!parent || typeof parent.checkpoint.source !== "string")
				throw new Error("The source video is no longer available");
			await this.renderClip(parent.checkpoint.source, clip, folder, signal, (p) =>
				this.update(job, "Rendering clip", p),
			);
			this.store.patchJob(job.id, { state: "succeeded", stage: "Ready", progress: 100 });
			return;
		}
		const source = await this.source(job, folder, signal);
		const info = await this.media.probe(source, signal);
		this.update(job, "Preparing transcript", 20, {
			source,
			duration: info.duration,
			width: info.width,
			height: info.height,
		});
		try {
			await this.media.thumbnail(source, join(folder, "thumbnail.jpg"), signal);
		} catch {
			signal.throwIfAborted();
		}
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
				const borrowed = await this.media.youtubeWords(job.source, signal);
				if (borrowed && covers(borrowed.words, 0, info.duration)) {
					words = borrowed.words;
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
				info.duration,
				job.options.language,
				signal,
				(chunk, offset) => {
					// A chunk checkpoint and its transcript commit together before recovery can skip it.
					this.store.db.transaction(() => {
						this.store.set(`internal.transcript.${job.id}`, chunk);
						this.update(job, "Transcribing locally", 20 + (offset / info.duration) * 35, {
							speechOffset: offset,
						});
					})();
				},
				this.store.get(`internal.transcript.${job.id}`, words),
				resume,
			);
			await Bun.write(transcriptPath, JSON.stringify(words));
			this.update(job, "Finding moments", 55, {
				transcribed: true,
				transcriptFrom: "own",
				spokenLanguage: job.options.language,
			});
		}
		if (!words.length)
			throw new Error("No speech was found. Try another video or make a manual clip.");
		if (!job.checkpoint.picked) {
			this.update(job, "Measuring audio reactions", 55);
			const loudness = await this.media.loudness(source, signal);
			const picks = await findClips(
				this.ai,
				words,
				info.duration,
				job.title,
				job.options,
				signal,
				job.id,
				{
					loudness,
					uploader: String(job.checkpoint.uploader ?? ""),
					onNote: (note) => this.update(job, "Finding moments", 60, { aiNote: note }),
					log: (message) => this.store.event("AI window skipped", message),
				},
			);
			this.store.db.transaction(() => {
				for (const pick of picks) {
					const clip: Clip = {
						...pick,
						id: crypto.randomUUID(),
						jobId: job.id,
						words: wordsInRange(words, pick.start, pick.end),
						style: {
							...job.options.style,
							captions:
								job.options.captions !== false && job.options.style.captions !== false,
						},
						state: "queued",
						error: null,
						revision: 1,
						renderedRevision: 0,
						file: null,
					};
					this.store.saveClip(clip);
				}
				this.update(job, "Rendering moments", 65, { picked: true });
			})();
		}
		const clips = this.store.clips(job.id);
		for (let index = 0; index < clips.length; index++) {
			const clip = clips[index]!;
			if (clip.state === "dropped") continue;
			if (
				clip.state === "succeeded" &&
				clip.renderedRevision === clip.revision &&
				clip.file &&
				existsSync(clip.file)
			)
				continue;
			this.update(
				job,
				`Rendering clip ${index + 1} of ${clips.length}`,
				65 + (index / clips.length) * 34,
			);
			await this.exactYoutubeClip(job, clip, source, folder, signal);
			if (!(await this.hearClip(job, clip, source, folder, words, signal))) continue;
			if (clip.style.captions !== false) {
				const context = { signal, jobId: job.id };
				if (!clip.heard)
					clip.words = await englishCaptions(
						this.ai,
						clip.words,
						String(job.checkpoint.spokenLanguage ?? job.options.language),
						job.title,
						context,
						() => this.englishPart(job, clip, folder, signal),
					);
				try {
					const talk = words
						.filter((word) => clip.start - 150 <= word.s && word.s < clip.start)
						.map((word) => word.w)
						.join(" ");
					if (!clip.heard?.proofread)
						clip.words = await fixHeard(this.ai, clip.words, talk, job.title, context);
					if (clip.heard) {
						clip.heard.words = clip.words;
						clip.heard.proofread = true;
						clip.heard.raw = false;
					}
				} catch (error) {
					signal.throwIfAborted();
					if (error instanceof Error && error.name === "AbortError") throw error;
				}
				const language = job.options.captionLanguage;
				if (language && language !== "auto") {
					try {
						clip.words = (
							await translateCaptions(
								this.ai,
								clip.words,
								language,
								job.title,
								"",
								context,
							)
						).words;
					} catch (error) {
						signal.throwIfAborted();
						if (error instanceof Error && error.name === "AbortError") throw error;
					}
				}
			}

			await this.renderClip(source, clip, folder, signal, (p) =>
				this.update(
					job,
					`Rendering clip ${index + 1} of ${clips.length}`,
					65 + ((index + p / 100) / clips.length) * 34,
				),
			);
		}
		const made = clips.filter((clip) => clip.state !== "dropped");
		this.store.patchJob(job.id, {
			state: "succeeded",
			stage: made.length ? "Ready" : "No strong moments found",
			progress: 100,
		});
		this.store.event(
			made.length ? "Your clips are ready" : "No strong moments found",
			`${job.title}: ${made.length} clips`,
		);
	}
	private async renderClip(
		source: string,
		clip: Clip,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void,
	) {
		const revision = clip.revision;
		clip.state = "running";
		this.store.saveClip(clip);
		try {
			const file = await this.renderer.render(source, clip, folder, signal, onProgress);
			const current = this.store.clip(clip.id);
			if (current && current.revision === revision)
				this.store.saveClip({
					...current,
					state: "succeeded",
					renderedRevision: revision,
					file,
					error: null,
				});
		} catch (error) {
			const current = this.store.clip(clip.id);
			if (current)
				this.store.saveClip({
					...current,
					state: signal.aborted ? "cancelled" : "failed",
					error: error instanceof Error ? error.message : String(error),
				});
			throw error;
		}
	}
}
