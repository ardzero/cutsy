import { friendly } from "./safe";
import type { Job, Clip } from "../../shared/model";
export const publicClip = (clip: Clip): Clip => {
	const {
		retainedSource: _source,
		heard: _heard,
		editedTranscript: _edited,
		captionCache: _captions,
		translationCache: _translations,
		...out
	} = clip;
	return {
		...out,
		...(_source && { trimBounds: { start: _source.start, end: _source.end } }),
		error: out.error ? friendly(out.error) : null,
		file: clip.file ? clip.id : null,
	};
};
export const publicJob = (job: Job, ahead?: number, held = false): Job => {
	const checkpoint: Record<string, unknown> = {};
	for (const key of [
		"duration",
		"live",
		"width",
		"height",
		"spokenLanguage",
		"transcriptFrom",
		"doneBlocks",
		"picked",
		"transcribed",
		"campaign",
		"campaignKey",
	])
		if (key in job.checkpoint) checkpoint[key] = job.checkpoint[key];
	let stage = job.stage;
	if (job.state === "queued" && ahead !== undefined) {
		if (ahead)
			stage = `${held ? "High demand right now" : "Waiting in line"}: ${ahead} video${ahead === 1 ? "" : "s"} ahead of yours`;
		else if (held) stage = "High demand right now: yours is next";
	}
	return {
		...job,
		error: job.error ? friendly(job.error) : null,
		source: job.kind === "url" ? job.source : "",
		checkpoint,
		stage,
	};
};
export const publicResult = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(publicResult);
	if (!value || typeof value !== "object") return value;
	const object = value as Record<string, unknown>;
	if (typeof object.jobId === "string" && typeof object.revision === "number")
		return publicClip(value as Clip);
	if (
		typeof object.source === "string" &&
		typeof object.kind === "string" &&
		object.checkpoint
	)
		return publicJob(value as Job);
	return Object.fromEntries(
		Object.entries(object).map(([key, item]) => [key, publicResult(item)]),
	);
};
