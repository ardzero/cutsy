import { Jobs } from "../jobs";
import { Templates } from "../templates";
import { Creators } from "../creators";
import { join } from "node:path";
import type { Clip, Job, Pick } from "../../../shared/model";
import type { Store } from "../store";
import type { Tools } from "../tools";
import type { LiveRecorder } from "./recorder";
import { manualSpan, retainLiveClip } from "./clips";
import { clipSpan } from "./segments";

export const submitLiveClip = async (
	store: Store,
	tools: Tools,
	job: Job,
	recorder: LiveRecorder,
	signal: AbortSignal,
	finished = false,
) => {
	const command = store.db
		.query<{ id: string; seconds: number }, [string]>(
			"SELECT id,seconds FROM live_commands WHERE job_id=? AND kind='clip' AND state='queued' ORDER BY rowid LIMIT 1",
		)
		.get(job.id);
	if (!command) return;
	try {
		const live = store.job(job.id)?.checkpoint.live as { elapsed?: number } | undefined;
		const pick = store.get<Pick | null>(`internal.livePick.${command.id}`, null);
		const span =
			pick ??
			manualSpan(
				(live?.elapsed ?? 0) * 16000,
				recorder.buffer.clock.state.clock,
				command.seconds,
			);
		if (pick && pick.end > recorder.buffer.clock.state.clock) {
			if (!finished) return;
			pick.end = recorder.buffer.clock.state.clock;
		}
		const effective = job.options.creatorId
			? new Jobs(store, new Templates(store)).options({
					creatorId: job.options.creatorId,
				})
			: job.options;
		const creators = new Creators(store);
		const source = await retainLiveClip(
			recorder.buffer,
			span.start,
			span.end,
			join(store.root, "jobs", job.id, "clips", `${command.id}.src.ts`),
			tools.path("ffmpeg"),
			signal,
		);
		const aligned = clipSpan(span, source.start, source.end);
		if (!aligned || aligned[1] - aligned[0] < 3)
			throw Error("That part of the stream was not recorded");
		const clip: Clip = {
			...pick,
			id: command.id,
			jobId: job.id,
			start: aligned[0],
			end: aligned[1],
			retainedSource: source,
			score: pick?.score ?? 0,
			category: pick?.category ?? "other",
			hook: effective.hookText || pick?.hook || "",
			title: pick?.title ?? `Clip from ${job.title}`,
			description: effective.descriptionText || pick?.description || "",
			hashtags: creators.withTags(pick?.hashtags ?? [], effective.campaignId ?? ""),
			highlight_words: pick?.highlight_words ?? [],
			reason: pick?.reason ?? "Clipped by hand",
			asked: !pick,
			words: [],
			style: effective.style,
			state: "queued",
			error: null,
			revision: 1,
			renderedRevision: 0,
			file: null,
		};
		store.db.transaction(() => {
			store.saveClip(clip);
			store.set(`internal.liveMadeAt.${clip.id}`, Date.now());
			store.set(`internal.liveLastClip.${job.id}`, Date.now());
			const render = store.createJob(job.source, "render", effective, clip.title);
			store.patchJob(render.id, { checkpoint: { clipId: clip.id } });
			store.db
				.query("UPDATE live_commands SET state='succeeded' WHERE id=?")
				.run(command.id);
		})();
	} catch (error) {
		if (signal.aborted) throw error;
		store.db
			.query("UPDATE live_commands SET state='failed',error=? WHERE id=?")
			.run(String(error), command.id);
	}
};
