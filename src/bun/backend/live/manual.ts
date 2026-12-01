import { join } from "node:path";
import type { Clip, Job } from "../../../shared/model";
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
) => {
	const command = store.db
		.query<{ id: string; seconds: number }, [string]>(
			"SELECT id,seconds FROM live_commands WHERE job_id=? AND kind='clip' AND state='queued' ORDER BY rowid LIMIT 1",
		)
		.get(job.id);
	if (!command) return;
	try {
		const live = store.job(job.id)?.checkpoint.live as { elapsed?: number } | undefined;
		const span = manualSpan(
			(live?.elapsed ?? 0) * 16000,
			recorder.buffer.clock.state.clock,
			command.seconds,
		);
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
			id: command.id,
			jobId: job.id,
			start: aligned[0],
			end: aligned[1],
			retainedSource: source,
			score: 0,
			category: "other",
			hook: "",
			title: `Clip from ${job.title}`,
			description: "",
			hashtags: [],
			highlight_words: [],
			reason: "Clipped by hand",
			asked: true,
			words: [],
			style: job.options.style,
			state: "queued",
			error: null,
			revision: 1,
			renderedRevision: 0,
			file: null,
		};
		store.db.transaction(() => {
			store.saveClip(clip);
			const render = store.createJob(job.source, "render", job.options, clip.title);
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
