import { sourceWordsInRange } from "../render";
import { shows } from "./clip-policy";
import { splitHook } from "../render-ass";
import { englishCaptions, translateCaptions } from "../brain/translation";
import { fixHeard } from "../brain/proofread";
import type { Job, Clip, Word } from "../../../shared/model";
import type { ClipStageContext } from "./clip-context";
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
	if (!(await stage.hearClip(job, clip, source, folder, words, signal))) return false;

	const span = JSON.stringify([clip.start, clip.end, "en2"]);
	const edits =
		clip.transcriptEdits?.filter(
			(edit) => edit.start < clip.end && clip.start < edit.end,
		) ?? [];
	const covered = edits.find((edit) => edit.start <= clip.start && clip.end <= edit.end);
	if (covered) clip.words = sourceWordsInRange(covered.words, clip.start, clip.end);
	else if (shows(clip).captions) {
		// A clip-local recording cannot supply words outside its measured interval.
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
				stage.ai,
				clip.words,
				String(job.checkpoint.spokenLanguage ?? job.options.language),
				job.title,
				context,
				() => stage.transcripts.englishPart(job, clip, folder, signal),
			);
		try {
			const talk = words
				.filter((word) => clip.start - 150 <= word.s && word.s < clip.start)
				.map((word) => word.w)
				.join(" ");
			if (!clip.heard?.proofread && clip.captionCache?.key !== span)
				clip.words = await fixHeard(stage.ai, clip.words, talk, job.title, context);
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
									stage.ai,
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
		if (edits.length) {
			// Preserve corrections after proofreading and translation, leaving machine caches intact.
			const fresh = sourceWordsInRange(clip.words, clip.start, clip.end);
			clip.words = [
				...fresh.filter(
					(word) =>
						!edits.some(
							(edit) => word.s >= edit.start - 0.05 && word.s < edit.end - 0.05,
						),
				),
				...edits.flatMap((edit) => sourceWordsInRange(edit.words, clip.start, clip.end)),
			].sort((a, b) => a.s - b.s);
		}
	}

	if (clip.revision === 1 && !job.options.hookText && splitHook(clip.hook)[1].length) {
		const others = stage.store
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
	const latest = stage.store.clip(clip.id);
	if (latest) {
		clip.title = latest.title;
		clip.description = latest.description;
		clip.hashtags = latest.hashtags;
		clip.draft = latest.draft;
	}
	stage.store.saveClip(clip);
	return true;
};
