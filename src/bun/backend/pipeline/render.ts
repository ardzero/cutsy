import { liveClipSettings } from "../live/settings";
import { Creators } from "../creators";
import { writeClipMetadata } from "../clip-metadata";
import type { Clip } from "../../../shared/model";
import type { ClipStageContext } from "./clip-context";
export const renderClip = async (
	stage: ClipStageContext,
	source: string,
	clip: Clip,
	folder: string,
	signal: AbortSignal,
	onProgress: (percent: number) => void,
) => {
	const revision = clip.revision;
	const latest = stage.store.clip(clip.id);
	if (latest) {
		clip.style = latest.style;
		clip.title = latest.title;
		clip.description = latest.description;
		clip.hashtags = latest.hashtags;
		clip.draft = latest.draft;
	}
	clip.state = "running";
	stage.store.saveClip(clip);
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
			stage.store.saveClip({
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
			stage.store.saveClip({
				...current,
				state:
					signal.aborted && signal.reason?.name !== "TimeoutError"
						? "cancelled"
						: "failed",
				error: error instanceof Error ? error.message : String(error),
			});
		throw error;
	}
};
