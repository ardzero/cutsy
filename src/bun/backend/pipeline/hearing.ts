import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { shows, speechLanguage } from "./clip-policy";
import { sourceRange } from "./range";
import { listen, NoSpeech } from "../brain/listen";
import type { Job, Clip, Word } from "../../../shared/model";
import type { ClipStageContext } from "./clip-context";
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
			signal.throwIfAborted();
			if (error instanceof Error && error.name === "AbortError") throw error;
			local = words
				.filter((word) => start <= word.s && word.s <= end)
				.map((word) => ({ ...word, s: word.s - start, e: word.e - start }));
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
		stage.store.savePipelineClip(clip);
		return true;
	} catch (error) {
		signal.throwIfAborted();
		if (error instanceof Error && error.name === "AbortError") throw error;
		if (error instanceof NoSpeech && !clip.asked) {
			clip.state = "dropped";
			clip.error = error.message;
			stage.store.savePipelineClip(clip);
			stage.store.event("A clip was left out", "Nobody talks in this clip.");
			return false;
		}
		stage.store.event(
			"Clip audio unavailable",
			error instanceof Error ? error.message : String(error),
		);
		return true;
	}
};
