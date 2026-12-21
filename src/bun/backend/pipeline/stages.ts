import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
	wordSchema,
	type Clip,
	type Job,
	type Options,
	type Pick,
	type Word,
} from "../../../shared/model";
import type { AIClient } from "../ai";
import type { WordTiming } from "../ai/timing";
import {
	NoSpeech,
	englishCaptions,
	fixHeard,
	listen,
	translateCaptions,
} from "../brain/captions";
import { round2 } from "../brain/text";
import { Creators } from "../creators";
import { writeClipMetadata } from "../jobs";
import { liveClipSettings } from "../live/clips";
import type { Media } from "../media";
import { covers, isYoutube } from "../media/helpers";
import { type Renderer, sourceWordsInRange } from "../render";
import { splitHook } from "../render-ass";
import type { Speech } from "../speech";
import type { Store } from "../store";
import type { Tools } from "../tools";
import { errorText, rethrowAbort } from "../util";

export { abortableDelay as abortableWait } from "../ai/helpers";

const moveWords = (words: Word[], seconds: number) =>
	words.map((w) => ({ ...w, s: round2(w.s + seconds), e: round2(w.e + seconds) }));

const spokenBase = (value: unknown) => String(value).toLowerCase().split("-")[0]!;

const readWords = async (path: string) =>
	z.array(wordSchema).parse(await Bun.file(path).json());

const clipWindow = (
	job: Job,
	clip: Clip,
	source: string,
	before: number,
	after: number,
) => {
	const range = sourceRange(job.options, Number(job.checkpoint.duration));
	const offset = source === clip.retainedSource?.path ? clip.retainedSource.start : 0;
	return {
		offset,
		start: Math.max(range.start, offset, clip.start - before),
		end: Math.min(
			range.end,
			offset ? clip.retainedSource!.end : Infinity,
			clip.end + after,
		),
	};
};

export const abortable = async <T>(
	pending: Promise<T>,
	signal: AbortSignal,
): Promise<T> => {
	signal.throwIfAborted();
	const aborted = Promise.withResolvers<never>();
	const onAbort = () => aborted.reject(signal.reason);
	signal.addEventListener("abort", onAbort, { once: true });
	try {
		const value = await Promise.race([pending, aborted.promise]);
		signal.throwIfAborted();
		return value;
	} finally {
		signal.removeEventListener("abort", onAbort);
	}
};

export const sourceRange = (options: Options, duration: number) => {
	const start = Math.trunc((options.rangeStart ?? 0) * 16000) / 16000;
	const end = Math.min(
		duration,
		Math.trunc((options.rangeEnd ?? duration) * 16000) / 16000,
	);
	if (
		!Number.isFinite(duration) ||
		!Number.isFinite(start) ||
		!Number.isFinite(end) ||
		end <= start
	)
		throw new Error(
			"The chosen part contains no video. Choose a start before the video ends.",
		);
	return { start, end, duration: end - start };
};

export const relativeWords = (words: Word[], start: number, end: number): Word[] =>
	moveWords(
		words.filter((w) => start <= w.s && w.s < end),
		-start,
	);

export const absolutePick = (pick: Pick, start: number): Pick => ({
	...pick,
	start: round2(pick.start + start),
	end: round2(pick.end + start),
});

export const shows = (clip: Clip) => ({
	captions: clip.style.captions !== false && clip.style.look?.cap.show !== false,
	heading: clip.style.hook !== false && clip.style.look?.hook.show !== false,
});

export const speechLanguage = (job: Job, tools: Tools) => {
	const spoken = spokenBase(job.checkpoint.spokenLanguage ?? "");
	if (spoken === "en" || spoken === "ar") {
		try {
			tools.path(`speech-${spoken}`);
			return spoken;
		} catch {}
	}
	return job.options.language === "en" || job.options.language === "ar"
		? job.options.language
		: "en";
};

export interface ClipStageContext {
	store: Store;
	tools: Tools;
	ai: AIClient;
	media: Media;
	speech: Speech;
	renderer: Renderer;
	transcripts: TranscriptSource;
	timing: WordTiming;
}

export const hearClip = async (
	stage: ClipStageContext,
	job: Job,
	clip: Clip,
	source: string,
	folder: string,
	words: Word[],
	signal: AbortSignal,
): Promise<boolean> => {
	if (
		clip.revision > 1 ||
		clip.heard ||
		!stage.store.get("listen", true) ||
		!(await stage.ai.canHear())
	)
		return true;
	const { offset, start, end } = clipWindow(job, clip, source, 8, 20);
	if (end - start < 3 || end - start > 240) return true;
	const soundFolder = join(folder, `${clip.id}-listening`);
	mkdirSync(soundFolder, { recursive: true });
	try {
		const sound = await stage.media.clipSound(
			source,
			soundFolder,
			start - offset,
			end - offset,
			signal,
		);
		let local: Word[];
		try {
			local = await stage.speech.transcribe(
				sound.wav,
				soundFolder,
				end - start,
				speechLanguage(job, stage.tools),
				signal,
				() => {},
			);
		} catch (error) {
			rethrowAbort(error, signal);
			local = words
				.filter((w) => start <= w.s && w.s <= end)
				.map((w) => ({ ...w, s: w.s - start, e: w.e - start }));
		}
		const got = await listen(stage.ai, {
			retime: shows(clip).captions
				? (language) => stage.timing.run(sound.audio, language, { signal, jobId: job.id })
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
		clip.start = round2(start + got.start);
		clip.end = round2(start + got.end);
		clip.words = moveWords(got.words, start);
		if (got.hook && shows(clip).heading && !job.options.hookText) clip.hook = got.hook;
		clip.heard = {
			start: clip.start,
			end: clip.end,
			lang: got.lang,
			words: clip.words,
			raw: !shows(clip).captions,
		};
		stage.store.savePipelineClip(clip);
		return true;
	} catch (error) {
		rethrowAbort(error, signal);
		if (error instanceof NoSpeech && !clip.asked) {
			clip.state = "dropped";
			clip.error = error.message;
			stage.store.savePipelineClip(clip);
			stage.store.event("A clip was left out", "Nobody talks in this clip.");
			return false;
		}
		stage.store.event("Clip audio unavailable", errorText(error));
		return true;
	}
};

export const prepare = async (
	stage: ClipStageContext,
	job: Job,
	clip: Clip,
	source: string,
	folder: string,
	words: Word[],
	signal: AbortSignal,
): Promise<boolean> => {
	await stage.transcripts.exactYoutubeClip(job, clip, source, folder, signal);
	if (!(await hearClip(stage, job, clip, source, folder, words, signal))) return false;

	const span = JSON.stringify([clip.start, clip.end, "en2"]);
	const spoken = String(job.checkpoint.spokenLanguage ?? job.options.language);
	const edits =
		clip.transcriptEdits?.filter((e) => e.start < clip.end && clip.start < e.end) ?? [];
	const covered = edits.find((e) => e.start <= clip.start && clip.end <= e.end);
	if (covered) clip.words = sourceWordsInRange(covered.words, clip.start, clip.end);
	else if (shows(clip).captions) {
		const cached = clip.captionCache?.key === span;
		if (
			edits.length &&
			clip.heard &&
			(clip.start < clip.heard.start || clip.end > clip.heard.end)
		)
			delete clip.heard;
		if (
			clip.heard &&
			clip.heard.start - 0.5 <= clip.start &&
			clip.end <= clip.heard.end + 0.5
		)
			clip.words = clip.heard.words.filter(
				(w) => clip.start - 0.3 <= w.s && w.s < clip.end,
			);
		else if (cached) clip.words = clip.captionCache!.words;
		else if (clip.revision > 1 || !clip.words.length)
			clip.words = words.filter((w) => clip.start - 1 <= w.s && w.s <= clip.end + 1);

		const context = { signal, jobId: job.id };
		if (!clip.heard && !cached)
			clip.words = await englishCaptions(
				stage.ai,
				clip.words,
				spoken,
				job.title,
				context,
				() => stage.transcripts.englishPart(job, clip, folder, signal),
			);
		try {
			const talk = words
				.filter((w) => clip.start - 150 <= w.s && w.s < clip.start)
				.map((w) => w.w)
				.join(" ");
			if (!clip.heard?.proofread && !cached)
				clip.words = await fixHeard(stage.ai, clip.words, talk, job.title, context);
			if (clip.heard) {
				clip.heard.words = clip.words;
				clip.heard.proofread = true;
				clip.heard.raw = false;
			}
		} catch (error) {
			rethrowAbort(error, signal);
		}
		clip.captionCache = { key: span, words: clip.words };
		const language = job.options.captionLanguage;
		clip.script = "";
		const translationKey = JSON.stringify([span, language]);
		if (language && language !== "auto") {
			try {
				if (clip.translationCache?.key !== translationKey) {
					const { words } = await translateCaptions(
						stage.ai,
						clip.words,
						language,
						job.title,
						"",
						context,
					);
					clip.translationCache = { key: translationKey, words };
				}
				clip.words = clip.translationCache.words;
				clip.script = ["ur", "hi"].includes(language) ? language : "";
			} catch (error) {
				rethrowAbort(error, signal);
			}
		}
		if (edits.length) {
			const fresh = sourceWordsInRange(clip.words, clip.start, clip.end);
			clip.words = [
				...fresh.filter(
					(w) => !edits.some((e) => w.s >= e.start - 0.05 && w.s < e.end - 0.05),
				),
				...edits.flatMap((e) => sourceWordsInRange(e.words, clip.start, clip.end)),
			].sort((a, b) => a.s - b.s);
		}
	}

	if (clip.revision === 1 && !job.options.hookText && splitHook(clip.hook)[1].length) {
		const others = stage.store
			.clips(job.id)
			.filter((o) => o.id !== clip.id && o.state !== "dropped");
		const allowed = Math.max(1, Math.ceil((others.length + 1) / 3));
		if (
			others.filter((o) => splitHook(o.hook)[1].length && o.score >= clip.score).length >=
			allowed
		)
			clip.hook = splitHook(clip.hook)[0];
	}
	signal.throwIfAborted();
	stage.store.savePipelineClip(clip);
	return true;
};

export const renderClip = async (
	stage: ClipStageContext,
	source: string,
	clip: Clip,
	folder: string,
	signal: AbortSignal,
	onProgress: (percent: number) => void,
) => {
	const revision = clip.revision;
	clip.state = "running";
	stage.store.savePipelineClip(clip);
	try {
		const offset = clip.retainedSource?.start ?? 0;
		const local = offset
			? {
					...clip,
					start: clip.start - offset,
					end: clip.end - offset,
					words: clip.words.map((w) => ({ ...w, s: w.s - offset, e: w.e - offset })),
				}
			: clip;
		const job = stage.store.job(clip.jobId);
		const key = String(
			job?.checkpoint.campaignKey ?? job?.options.campaignId ?? "",
		).replace(/^campaign-/, "");
		const file = await stage.renderer.render(
			source,
			local,
			folder,
			signal,
			onProgress,
			liveClipSettings(stage.store, clip.id)?.extras ??
				new Creators(stage.store).clipExtras(key),
		);
		const current = stage.store.clip(clip.id);
		if (current && current.revision === revision) {
			stage.store.savePipelineClip({
				...current,
				state: "succeeded",
				renderedRevision: revision,
				file,
				error: null,
			});
			try {
				writeClipMetadata(stage.store.root, stage.store.clip(clip.id)!);
			} catch {
				stage.store.event(
					"Metadata sidecar unavailable",
					"The clip is saved in the library.",
				);
			}
		}
	} catch (error) {
		const current = stage.store.clip(clip.id);
		if (current)
			stage.store.savePipelineClip({
				...current,
				state:
					signal.aborted && signal.reason?.name !== "TimeoutError"
						? "cancelled"
						: "failed",
				error: errorText(error),
			});
		throw error;
	}
};

type Progress = (
	job: Job,
	stage: string,
	progress: number,
	checkpoint?: Record<string, unknown>,
) => void;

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
		const key = `internal.transcript.${job.id}`;
		const finish = async (transcriptFrom: "youtube" | "own", spokenLanguage: string) => {
			this.store.set(key, words);
			await Bun.write(transcriptPath, JSON.stringify(words));
			this.update(job, "Finding moments", 55, {
				transcribed: true,
				transcriptFrom,
				spokenLanguage,
			});
		};
		let words: Word[] = [];
		if (existsSync(transcriptPath)) words = await readWords(transcriptPath);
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
						...this.store.get<Word[]>(key, []).filter((w) => w.s < range.start),
						...borrowed.words.filter((w) => range.start <= w.s && w.s < range.end),
					];
					await finish("youtube", borrowed.language);
				}
			} catch (error) {
				rethrowAbort(error, signal);
			}
		}
		if (!job.checkpoint.transcribed) {
			words = await this.speech.transcribe(
				source,
				folder,
				duration,
				job.options.language,
				signal,
				(chunk, offset) => {
					this.store.db.transaction(() => {
						this.store.set(key, chunk);
						this.update(
							job,
							"Transcribing locally",
							20 + ((offset - range.start) / range.duration) * 35,
							{ speechOffset: offset },
						);
					})();
				},
				this.store.get(key, words),
				Number(job.checkpoint.speechOffset ?? 0),
				range.start,
				range.end,
			);
			await finish("own", job.options.language);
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
		if (existsSync(path)) english = await readWords(path);
		else {
			let pending = this.english.get(job.id);
			if (!pending) {
				pending = (async () => {
					let result: Word[] = [];
					try {
						result =
							(await this.media.youtubeWords(job.source, signal, true))?.words ?? [];
						signal.throwIfAborted();
					} catch (error) {
						rethrowAbort(error, signal);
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
		return english.filter((w) => clip.start - 0.5 <= w.s && w.s <= clip.end + 0.5);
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
			!shows(clip).captions ||
			clip.revision > 1
		)
			return;
		const language = spokenBase(job.checkpoint.spokenLanguage ?? job.options.language);
		if (!["en", "ar"].includes(language)) return;
		try {
			this.tools.path(`speech-${language}`);
		} catch {
			return;
		}
		const { offset, start, end } = clipWindow(job, clip, source, 1.5, 1.5);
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
			if (local.length >= 3) clip.words = moveWords(local, start);
		} catch (error) {
			rethrowAbort(error, signal);
		}
	}
}
