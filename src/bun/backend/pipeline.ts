import { writeClipMetadata } from "./clip-metadata";
import { cpus } from "node:os";
import { shows, speechLanguage } from "./pipeline/clip-policy";
import { splitHook } from "./render-ass";
import { abortable, abortableWait } from "./pipeline/wait";
import { neededHeight } from "./render-layout";
import { legacyLook } from "../../shared/templates";
import { JobSources } from "./job-sources";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Job, type Clip, type Word } from "../../shared/model";
import { Store } from "./store";
import { AIClient } from "./ai";
import { Media } from "./media";
import { Speech } from "./speech";
import { Renderer, wordsInRange } from "./render";
import { englishCaptions, translateCaptions } from "./brain/translation";
import { sourceRange, relativeWords, absolutePick } from "./pipeline/range";
import { WordTiming } from "./ai/timing";
import { TranscriptSource } from "./pipeline/transcript";
import { listen, NoSpeech } from "./brain/listen";
import { fixHeard } from "./brain/proofread";
import { findClips } from "./brain";
import { detect } from "./games";
import { apply as applyHashtags } from "./hashtags";
import type { Tools } from "./tools";
import { motionMap, staticRanges, rejectStatic } from "./quality";

export class Pipeline {
	clipTimeoutMs = 900000;
	private activeClips = 0;
	private clipWorkers = Math.max(2, Math.min(6, Math.floor(cpus().length / 3)));
	readonly ai: AIClient;
	readonly media: Media;
	readonly speech: Speech;
	readonly renderer: Renderer;
	readonly transcripts: TranscriptSource;
	readonly timing: WordTiming;
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		ai?: AIClient,
	) {
		this.ai = ai ?? new AIClient(store);
		this.timing = new WordTiming(this.ai);
		this.media = new Media(tools);
		this.speech = new Speech(tools, this.media);
		this.renderer = new Renderer(tools);
		this.transcripts = new TranscriptSource(
			store,
			tools,
			this.media,
			this.speech,
			this.update.bind(this),
		);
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
		job.checkpoint = { ...this.store.job(job.id)?.checkpoint, ...checkpoint };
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
		if (metadata.live)
			throw new Error(
				"That is not a finished video. Add the channel as a streamer to record it live.",
			);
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

	private async hearClip(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		words: Word[],
		signal: AbortSignal,
	): Promise<boolean> {
		if (
			clip.revision > 1 ||
			clip.heard ||
			!this.store.get("listen", true) ||
			!(await this.ai.canHear())
		)
			return true;
		const range = sourceRange(job.options, Number(job.checkpoint.duration));
		const offset = source === clip.retainedSource?.path ? clip.retainedSource.start : 0;
		const start = Math.max(range.start, offset, clip.start - 8),
			end = Math.min(
				range.end,
				offset ? clip.retainedSource!.end : Infinity,
				clip.end + 20,
			);
		if (end - start < 3 || end - start > 240) return true;
		const soundFolder = join(folder, `${clip.id}-listening`);
		mkdirSync(soundFolder, { recursive: true });
		try {
			const sound = await this.media.clipSound(
				source,
				soundFolder,
				start - offset,
				end - offset,
				signal,
			);
			let local: Word[];
			try {
				local = await this.speech.transcribe(
					sound.wav,
					soundFolder,
					end - start,
					speechLanguage(job, this.tools),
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
				retime: shows(clip).captions
					? (language) =>
							this.timing.run(sound.audio, language, { signal, jobId: job.id })
					: undefined,
				near: clip.asked,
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
				heading: shows(clip).heading,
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
			if (got.hook && shows(clip).heading && !job.options.hookText) clip.hook = got.hook;
			clip.heard = {
				start: clip.start,
				end: clip.end,
				lang: got.lang,
				words: clip.words,
				raw: !shows(clip).captions,
			};
			this.store.saveClip(clip);
			return true;
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof Error && error.name === "AbortError") throw error;
			if (error instanceof NoSpeech && !clip.asked) {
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

	async execute(job: Job, parentSignal: AbortSignal): Promise<void> {
		const lifetime = new AbortController();
		const signal = AbortSignal.any([parentSignal, lifetime.signal]);
		try {
			await this.run(job, signal, lifetime);
		} finally {
			lifetime.abort();
		}
	}
	private async run(
		job: Job,
		signal: AbortSignal,
		lifetime: AbortController,
	): Promise<void> {
		const folder = join(this.store.root, "jobs", job.id);
		mkdirSync(folder, { recursive: true });
		if (job.kind === "render") {
			const clip = this.store.clip(String(job.checkpoint.clipId));
			if (!clip) throw new Error("Clip is missing");
			const parent = this.store.job(clip.jobId);
			if (!parent) throw new Error("The source video is no longer available");
			await this.exclusive(clip, signal, async (bounded) => {
				const current = this.store.clip(clip.id);
				if (!current) throw new Error("Clip is missing");
				if (
					current.state === "succeeded" &&
					current.renderedRevision === current.revision &&
					current.file &&
					existsSync(current.file)
				)
					return;
				const resolved = await new JobSources(this.store, this.tools, this.media).resolve(
					parent,
					current,
					bounded,
				);
				bounded.throwIfAborted();
				const audio =
					typeof parent.checkpoint.audio === "string" &&
					existsSync(parent.checkpoint.audio)
						? parent.checkpoint.audio
						: resolved.source;
				await this.prepare(
					parent,
					current,
					audio,
					folder,
					this.store.get<Word[]>(`internal.transcript.${parent.id}`, []),
					bounded,
				);
				bounded.throwIfAborted();
				await this.renderClip(resolved.source, current, folder, bounded, (p) =>
					this.update(job, "Rendering clip", p),
				);
			});
			this.update(job, "Ready", 100);
			this.store.patchJob(job.id, { state: "succeeded" });
			return;
		}

		signal.throwIfAborted();
		let source: string;
		let duration: number;
		let wholePromise: Promise<string | null> = Promise.resolve(null);
		const wholeLifetime = new AbortController();
		const wholeSignal = AbortSignal.any([signal, wholeLifetime.signal]);
		const height = neededHeight(
			job.options.style.look ??
				legacyLook(job.options.style.preset, job.options.style.layout),
		);
		if (job.kind === "url") {
			const metadata = job.checkpoint.metadataReady
				? {
						title: job.title,
						uploader: String(job.checkpoint.uploader ?? ""),
						duration: Number(job.checkpoint.duration),
						live: false,
					}
				: await this.media.metadata(job.source, signal);
			signal.throwIfAborted();
			if (metadata.live)
				throw new Error("This link is live. Record it from the creator instead.");
			job.title = metadata.title;
			duration = metadata.duration;
			this.store.patchJob(job.id, { title: job.title });
			if (!existsSync(join(folder, "thumbnail.jpg")))
				await this.media.saveThumb(folder, signal, job.source);
			signal.throwIfAborted();
			this.update(job, "Downloading audio", 1, { duration, uploader: metadata.uploader });
			const cached = job.checkpoint.audio;
			source =
				typeof cached === "string" && existsSync(cached)
					? cached
					: await this.media.downloadAudio(job.source, folder, signal, (p) =>
							this.update(job, "Downloading audio", p * 0.1),
						);
			signal.throwIfAborted();
			if (!duration) duration = await this.media.audioDuration(source, signal);
			this.update(job, "Preparing transcript", 14, {
				audio: source,
				duration,
				metadataReady: true,
			});
			const span = sourceRange(job.options, duration).duration;
			if (span <= 2400 && height <= 1080) {
				wholePromise = (async () => {
					const cached = job.checkpoint.source;
					if (typeof cached === "string" && existsSync(cached)) return cached;
					for (let attempt = 0; attempt < 2; attempt++) {
						try {
							const video = await this.media.download(
								job.source,
								folder,
								wholeSignal,
								() => {},
							);
							wholeSignal.throwIfAborted();
							const info = await this.media.probe(video, wholeSignal);
							wholeSignal.throwIfAborted();
							this.update(job, job.stage, job.progress, {
								source: video,
								width: info.width,
								height: info.height,
							});
							return video;
						} catch (error) {
							wholeSignal.throwIfAborted();
							this.store.event("Whole video retry", String(error));
						}
					}
					return null;
				})();
				// Observe rejection immediately even while transcription is using the audio.
				void wholePromise.catch(() => {});
			}
		} else {
			source = await this.source(job, folder, signal);
			signal.throwIfAborted();
			const info = await this.media.probe(source, signal);
			signal.throwIfAborted();
			duration = info.duration;
			this.update(job, "Preparing transcript", 14, {
				source,
				duration,
				width: info.width,
				height: info.height,
			});
			wholePromise = Promise.resolve(source);
			try {
				await this.media.thumbnail(source, join(folder, "thumbnail.jpg"), signal);
			} catch {
				signal.throwIfAborted();
			}
		}
		if (!job.options.game) {
			job.options = { ...job.options, game: detect(job.title)[0] ?? "" };
			this.store.patchJob(job.id, { options: job.options });
		}
		const fullRange = sourceRange(job.options, duration);
		const blocks: Array<{ start: number; end: number; duration: number }> = [];
		const step = fullRange.duration > 1200 ? 600 : fullRange.duration;
		for (let start = fullRange.start; start < fullRange.end; start += step)
			blocks.push({
				start,
				end: Math.min(fullRange.end, start + step),
				duration: Math.min(step, fullRange.end - start),
			});
		const pending: Promise<void>[] = [];
		const scheduled = new Set<string>();
		let failure: unknown;
		const schedule = (clip: Clip, words: Word[]) => {
			if (
				scheduled.has(clip.id) ||
				clip.state === "dropped" ||
				(clip.state === "succeeded" &&
					clip.renderedRevision === clip.revision &&
					clip.file &&
					existsSync(clip.file))
			)
				return;
			scheduled.add(clip.id);
			const task = this.make(
				structuredClone(job),
				clip,
				source,
				folder,
				words,
				signal,
				() => wholePromise,
			).catch((error) => {
				if (signal.aborted) failure = error;
				else {
					this.store.saveClip({
						...this.store.clip(clip.id)!,
						state: "failed",
						error: String(error),
					});
					this.store.event("Clip failed", String(error));
				}
			});
			pending.push(task);
		};
		try {
			for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
				signal.throwIfAborted();
				const range = blocks[blockIndex]!;
				if (Number(job.checkpoint.doneBlocks ?? 0) > blockIndex) {
					for (const clip of this.store.clips(job.id))
						schedule(clip, this.store.get<Word[]>(`internal.transcript.${job.id}`, []));
					continue;
				}
				const originalOptions = job.options;
				job.options = {
					...originalOptions,
					rangeStart: range.start,
					rangeEnd: range.end,
				};
				let words: Word[];
				try {
					words = await this.transcripts.load(job, source, folder, duration, signal);
				} finally {
					job.options = originalOptions;
				}
				signal.throwIfAborted();
				job.options = this.store.job(job.id)?.options ?? originalOptions;
				if (Number(job.checkpoint.doneBlocks ?? 0) <= blockIndex) {
					this.update(job, "Measuring audio reactions", 55);
					const loudness = await this.media.loudness(
						source,
						signal,
						range.start,
						range.duration,
					);
					const relativePicks =
						this.store.clips(job.id).length >= job.options.maxClips ||
						relativeWords(words, range.start, range.end).length < 8
							? []
							: await findClips(
									this.ai,
									relativeWords(words, range.start, range.end),
									range.duration,
									job.title,
									{
										...job.options,
										maxClips: Math.max(
											1,
											Math.ceil(
												(job.options.maxClips - this.store.clips(job.id).length) /
													(blocks.length - blockIndex),
											),
										),
									},
									signal,
									job.id,
									{
										loudness,
										uploader: String(job.checkpoint.uploader ?? ""),
										onNote: (note) =>
											this.update(job, "Finding moments", 60, { aiNote: note }),
										log: (message) => this.store.event("AI window skipped", message),
									},
								);
					const statics = this.store.get("skipStatic", false)
						? staticRanges(await motionMap(this.tools, source, signal))
						: [];
					const picks = relativePicks
						.map((pick) => absolutePick(pick, range.start))
						.filter((pick) => {
							if (!rejectStatic(pick.start, pick.end, statics)) return true;
							this.store.event(
								"A clip was left out",
								`A clip from ${Math.round(pick.start)}s sat in an ad break or a static screen.`,
							);
							return false;
						});
					this.store.db.transaction(() => {
						for (const pick of picks) {
							const clip: Clip = {
								...pick,
								...(job.options.hookText ? { hook: job.options.hookText } : {}),
								...(job.options.descriptionText
									? { description: job.options.descriptionText, fixedDescription: true }
									: {}),
								id: crypto.randomUUID(),
								jobId: job.id,
								words: wordsInRange(words, pick.start, pick.end),
								style: {
									...job.options.style,
									captions:
										job.options.captions !== false &&
										job.options.style.captions !== false,
								},
								state: "queued",
								error: null,
								revision: 1,
								renderedRevision: 0,
								file: null,
							};
							if (!clip.fixedDescription)
								applyHashtags(
									clip,
									words,
									job.title,
									String(job.checkpoint.uploader ?? ""),
									job.options.game,
								);
							this.store.saveClip(clip);
						}
						this.update(job, "Rendering moments", 65, {
							doneBlocks: blockIndex + 1,
							transcribed: false,
							speechOffset: range.end,
						});
					})();
				}
				for (const clip of this.store.clips(job.id)) schedule(clip, words);
			}
			await Promise.all(pending);
			signal.throwIfAborted();
			if (failure) throw failure;
		} catch (error) {
			lifetime.abort(error);
			throw error;
		} finally {
			wholeLifetime.abort();
			await Promise.allSettled([wholePromise, ...pending]);
		}
		const clips = this.store.clips(job.id);

		signal.throwIfAborted();
		this.update(job, "Finishing", 100);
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
	private async exclusive(
		clip: Clip,
		signal: AbortSignal,
		work: (signal: AbortSignal) => Promise<void>,
	) {
		while (this.activeClips >= this.clipWorkers) await abortableWait(100, signal);
		signal.throwIfAborted();
		this.activeClips++;
		const owner = crypto.randomUUID();
		const timeout = AbortSignal.any([signal, AbortSignal.timeout(this.clipTimeoutMs)]);
		try {
			while (
				!this.store.acquireClip(clip.id, owner, Date.now() + this.clipTimeoutMs + 1000)
			)
				await abortableWait(100, timeout);
		} catch (error) {
			this.activeClips--;
			throw error;
		}
		const began = Date.now();
		this.store.set(`internal.clipBegan.${clip.id}`, began);
		try {
			timeout.throwIfAborted();
			await work(timeout);
			timeout.throwIfAborted();
		} finally {
			this.activeClips--;
			this.store.releaseClip(clip.id, owner);
			this.store.set(`internal.clipBegan.${clip.id}`, 0);
			this.store.set(`internal.clipSeconds.${clip.id}`, (Date.now() - began) / 1000);
		}
	}
	private async make(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		words: Word[],
		signal: AbortSignal,
		whole: () => Promise<string | null>,
	) {
		await this.exclusive(clip, signal, async (bounded) => {
			const current = this.store.clip(clip.id);
			if (
				!current ||
				current.state === "dropped" ||
				(current.state === "succeeded" &&
					current.renderedRevision === current.revision &&
					current.file &&
					existsSync(current.file))
			)
				return;
			await this.makeUnlocked(job, current, source, folder, words, bounded, whole);
		});
	}

	private async makeUnlocked(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		words: Word[],
		signal: AbortSignal,
		whole: () => Promise<string | null>,
	) {
		const cached = await abortable(whole(), signal);
		signal.throwIfAborted();
		let video = cached;
		if (!video) {
			const resolved = await new JobSources(this.store, this.tools, this.media).fetch(
				job,
				clip,
				signal,
			);
			signal.throwIfAborted();
			video = resolved.source;
		}
		if (!(await this.prepare(job, clip, source, folder, words, signal))) return;

		await this.renderClip(video, clip, folder, signal, (p) =>
			this.update(job, `Rendering clip ${clip.title}`, 65 + p * 0.34),
		);
	}

	private async prepare(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		words: Word[],
		signal: AbortSignal,
	): Promise<boolean> {
		await this.transcripts.exactYoutubeClip(job, clip, source, folder, signal);
		if (!(await this.hearClip(job, clip, source, folder, words, signal))) return false;

		const span = JSON.stringify([clip.start, clip.end, "en2"]);
		if (shows(clip).captions) {
			if (
				clip.heard &&
				clip.heard.start - 0.5 <= clip.start &&
				clip.end <= clip.heard.end + 0.5
			)
				clip.words = clip.heard.words.filter(
					(word) => clip.start - 0.3 <= word.s && word.s < clip.end,
				);
			else if (clip.captionCache?.key === span) clip.words = clip.captionCache.words;
			else if (clip.revision > 1 || !clip.words.length)
				clip.words = words.filter(
					(word) => clip.start - 1 <= word.s && word.s <= clip.end + 1,
				);

			const context = { signal, jobId: job.id };
			if (!clip.heard && clip.captionCache?.key !== span)
				clip.words = await englishCaptions(
					this.ai,
					clip.words,
					String(job.checkpoint.spokenLanguage ?? job.options.language),
					job.title,
					context,
					() => this.transcripts.englishPart(job, clip, folder, signal),
				);
			try {
				const talk = words
					.filter((word) => clip.start - 150 <= word.s && word.s < clip.start)
					.map((word) => word.w)
					.join(" ");
				if (!clip.heard?.proofread && clip.captionCache?.key !== span)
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
			clip.captionCache = { key: span, words: clip.words };
			const language = job.options.captionLanguage;
			clip.script = "";
			const translationKey = JSON.stringify([span, language]);
			if (language && language !== "auto") {
				try {
					clip.words =
						clip.translationCache?.key === translationKey
							? clip.translationCache.words
							: (
									await translateCaptions(
										this.ai,
										clip.words,
										language,
										job.title,
										"",
										context,
									)
								).words;
					clip.translationCache = { key: translationKey, words: clip.words };
					clip.script = ["ur", "hi"].includes(language) ? language : "";
				} catch (error) {
					signal.throwIfAborted();
					if (error instanceof Error && error.name === "AbortError") throw error;
				}
			}
		}

		if (clip.revision === 1 && !job.options.hookText && splitHook(clip.hook)[1].length) {
			const others = this.store
				.clips(job.id)
				.filter((other) => other.id !== clip.id && other.state !== "dropped");
			const allowed = Math.max(1, Math.ceil((others.length + 1) / 3));
			if (
				others.filter(
					(other) => splitHook(other.hook)[1].length && other.score >= clip.score,
				).length >= allowed
			)
				clip.hook = splitHook(clip.hook)[0];
		}
		signal.throwIfAborted();
		const latest = this.store.clip(clip.id);
		if (latest) {
			clip.title = latest.title;
			clip.description = latest.description;
			clip.hashtags = latest.hashtags;
			clip.draft = latest.draft;
		}
		this.store.saveClip(clip);
		return true;
	}

	private async renderClip(
		source: string,
		clip: Clip,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void,
	) {
		const revision = clip.revision;
		const latest = this.store.clip(clip.id);
		if (latest) {
			clip.style = latest.style;
			clip.title = latest.title;
			clip.description = latest.description;
			clip.hashtags = latest.hashtags;
			clip.draft = latest.draft;
		}
		clip.state = "running";
		this.store.saveClip(clip);
		try {
			const offset = clip.retainedSource?.start ?? 0;
			const local = offset
				? {
						...clip,
						start: clip.start - offset,
						end: clip.end - offset,
						words: clip.words.map((word) => ({
							...word,
							s: word.s - offset,
							e: word.e - offset,
						})),
					}
				: clip;
			const file = await this.renderer.render(source, local, folder, signal, onProgress);
			const current = this.store.clip(clip.id);
			if (current && current.revision === revision) {
				this.store.saveClip({
					...current,
					state: "succeeded",
					renderedRevision: revision,
					file,
					error: null,
				});
				try {
					writeClipMetadata(this.store.root, this.store.clip(clip.id)!);
				} catch {
					this.store.event(
						"Metadata sidecar unavailable",
						"The clip is saved in the library.",
					);
				}
			}
		} catch (error) {
			const current = this.store.clip(clip.id);
			if (current)
				this.store.saveClip({
					...current,
					state:
						signal.aborted && signal.reason?.name !== "TimeoutError"
							? "cancelled"
							: "failed",
					error: error instanceof Error ? error.message : String(error),
				});
			throw error;
		}
	}
}
