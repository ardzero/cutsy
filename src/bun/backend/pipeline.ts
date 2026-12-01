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
			this.update(job, "Finding moments", 55, { transcribed: true });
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
			if (clip.style.captions !== false) {
				const context = { signal, jobId: job.id };
				clip.words = await englishCaptions(
					this.ai,
					clip.words,
					job.options.language,
					job.title,
					context,
				);
				try {
					const talk = words
						.filter((word) => clip.start - 150 <= word.s && word.s < clip.start)
						.map((word) => word.w)
						.join(" ");
					clip.words = await fixHeard(this.ai, clip.words, talk, job.title, context);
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
		this.store.patchJob(job.id, {
			state: "succeeded",
			stage: clips.length ? "Ready" : "No strong moments found",
			progress: 100,
		});
		this.store.event(
			clips.length ? "Your clips are ready" : "No strong moments found",
			`${job.title}: ${clips.length} clips`,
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
