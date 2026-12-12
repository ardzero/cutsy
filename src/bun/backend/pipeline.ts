import { liveClipSettings } from "./live/settings";
import { Creators } from "./creators";
import { Jobs } from "./jobs";
import { Templates } from "./templates";
import { renderClip } from "./pipeline/render";
import { prepare } from "./pipeline/prepare";
import { hearClip } from "./pipeline/hearing";
import { cpus } from "node:os";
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
import { sourceRange, relativeWords, absolutePick } from "./pipeline/range";
import { WordTiming } from "./ai/timing";
import { TranscriptSource } from "./pipeline/transcript";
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
		return hearClip(
			{ ...this, hearClip: this.hearClip.bind(this) },
			job,
			clip,
			source,
			folder,
			words,
			signal,
		);
	}

	async execute(job: Job, parentSignal: AbortSignal): Promise<void> {
		const lifetime = new AbortController();
		const signal = AbortSignal.any([parentSignal, lifetime.signal]);
		try {
			const creators = new Creators(this.store, this.tools);
			if (
				job.options.creatorId &&
				creators.get(job.options.creatorId) &&
				job.kind !== "render"
			) {
				if (!("campaignKey" in job.checkpoint)) {
					job.options = new Jobs(this.store, new Templates(this.store)).options(
						job.options,
					);
					job.checkpoint.campaignKey = job.options.campaignId || "";
					this.store.patchJob(job.id, {
						options: job.options,
						checkpoint: job.checkpoint,
					});
				}
				creators.log(job.options.creatorId!, `Processing ${job.title}`);
			}
			await this.run(job, signal, lifetime);
			if (job.options.creatorId)
				creators.log(job.options.creatorId, `Completed ${job.title}`);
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
			let parent = this.store.job(clip.jobId);
			if (!parent) throw new Error("The source video is no longer available");
			const snapshot = liveClipSettings(this.store, clip.id);
			if (snapshot) parent = { ...parent, options: snapshot.options };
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
					const current = this.store.clip(clip.id);
					if (
						!current ||
						current.revision !== clip.revision ||
						current.state === "dropped"
					)
						return;
					this.store.savePipelineClip({
						...current,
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
		return prepare(
			{ ...this, hearClip: this.hearClip.bind(this) },
			job,
			clip,
			source,
			folder,
			words,
			signal,
		);
	}

	private async renderClip(
		source: string,
		clip: Clip,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void,
	) {
		return renderClip(
			{ ...this, hearClip: this.hearClip.bind(this) },
			source,
			clip,
			folder,
			signal,
			onProgress,
		);
	}
}
