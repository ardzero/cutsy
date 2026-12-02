import { abortableWait } from "../pipeline/wait";
import { captureLiveClipSettings, saveLiveClipSettings } from "./settings";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Clip, Job, Pick } from "../../../shared/model";
import type { Store } from "../store";
import type { Tools } from "../tools";
import type { LiveRecorder } from "./recorder";
import { manualSpan, retainLiveClip } from "./clips";
import type { AIClient } from "../ai";
import type { Speech } from "../speech";
import type { Word } from "../../../shared/model";
import { describeClip } from "../brain/description";
import { alignLiveAudio, cutAlignedLiveClip } from "./clips";
import { clipSpan } from "./segments";

export const submitLiveClip = async (
	store: Store,
	tools: Tools,
	job: Job,
	recorder: LiveRecorder,
	signal: AbortSignal,
	finished = false,
	dependencies?: { speech: Speech; ai: AIClient },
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
		const settings = captureLiveClipSettings(
			store,
			job,
			pick?.hashtags ?? [],
			command.id,
		);
		const effective = settings.options;
		const cut = async (start: number, end: number) => {
			const began = Date.now();
			let movedAt = began,
				seen = recorder.buffer.clock.state.clock;
			while (!finished && Date.now() - began < 150000) {
				const recording = await recorder.scan();
				const clock = recorder.buffer.clock.state.clock;
				if (!recording || clock >= end + 22) break;
				if (clock > seen + 0.5) {
					movedAt = Date.now();
					seen = clock;
				} else if (Date.now() - movedAt > 20000) break;
				await abortableWait(1000, signal);
			}
			const segments = recorder.buffer.segments;
			const first = segments[0]?.start ?? start;
			const last = segments.at(-1)?.end ?? end;
			return retainLiveClip(
				recorder.buffer,
				Math.max(first, start - 8),
				Math.min(last, end + 22),
				join(store.root, "jobs", job.id, "clips", `${command.id}.src.ts`),
				tools.path("ffmpeg"),
				signal,
			);
		};
		const source = await cutAlignedLiveClip(
			span,
			store.get<number>(`internal.liveClockFix.${job.id}`, 0),
			cut,
			async (source, guess) => {
				if (!dependencies) return guess;
				try {
					const folder = join(store.root, "jobs", job.id, "clips", `${command.id}-align`);
					mkdirSync(folder, { recursive: true });
					const heard = await dependencies.speech.transcribe(
						source.path,
						folder,
						source.end - source.start,
						job.options.language || "en",
						signal,
						() => {},
					);
					return alignLiveAudio(
						heard,
						store.get<Word[]>(`internal.transcript.${job.id}`, []),
						guess,
						source.end - source.start,
					);
				} catch {
					signal.throwIfAborted();
					return guess;
				}
			},
			(fix) => store.set(`internal.liveClockFix.${job.id}`, fix),
		);
		const description =
			!pick && dependencies
				? await describeClip(
						dependencies.ai,
						{
							mode: "manual",
							title: job.title,
							text: store
								.get<Word[]>(`internal.transcript.${job.id}`, [])
								.filter((word) => word.s >= span.start && word.s < span.end)
								.map((word) => word.w)
								.join(" "),
						},
						signal,
					)
				: undefined;
		const aligned = clipSpan(span, source.start, source.end);
		if (!aligned || aligned[1] - aligned[0] < 3)
			throw Error("That part of the stream was not recorded");
		const clip: Clip = {
			...description,
			...pick,
			id: command.id,
			jobId: job.id,
			start: aligned[0],
			end: aligned[1],
			retainedSource: source,
			score: pick?.score ?? description?.score ?? 0,
			category: pick?.category ?? description?.category ?? "other",
			hook: effective.hookText || pick?.hook || description?.hook || "",
			title: pick?.title ?? description?.title ?? `Clip from ${job.title}`,
			description:
				effective.descriptionText || pick?.description || description?.description || "",
			hashtags: settings.hashtags,
			highlight_words: pick?.highlight_words ?? description?.highlight_words ?? [],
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
			saveLiveClipSettings(store, clip.id, settings);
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
