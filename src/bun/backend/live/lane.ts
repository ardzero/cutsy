import { submitLiveClip } from "./manual";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import type { Job } from "../../../shared/model";
import type { Store } from "../store";
import type { Tools } from "../tools";
import { Media } from "../media";
import { isTwitch, startAdRelay } from "../adskip";
import { abortableWait } from "../pipeline/wait";
import { nativeCaptureDriver } from "./capture";
import { LiveRecorder } from "./recorder";
import { resolveLive } from "./resolve";
import { LiveSession } from "./session";

/** The worker owns this lane for the entire recording, including recorder retries. */
export const runLive = async (
	store: Store,
	tools: Tools,
	job: Job,
	signal: AbortSignal,
) => {
	const directory = join(store.root, "jobs", job.id, "buffer");
	mkdirSync(directory, { recursive: true });
	const media = new Media(tools);
	const recorder = new LiveRecorder(
		directory,
		nativeCaptureDriver,
		async (path) => (await media.probe(path, signal)).duration,
	);
	const session = new LiveSession(recorder, tools.path("ffmpeg"), {
		resolve: async (recordingSignal) => {
			const info = await resolveLive(media, job.source, 720, recordingSignal);
			store.patchJob(job.id, { title: info.title || job.title });
			return info;
		},
		// B3a manual clips hear their retained source through Pipeline.prepare.
		// PCM stays on disk until that path has consumed it.
		consume: async () => {},
		prepare: async (urls, recordingSignal) => {
			const relays = urls.map((url) =>
				isTwitch(url) ? startAdRelay(url, recordingSignal) : null,
			);
			return {
				urls: urls.map((url, index) => relays[index]?.url ?? url),
				close: async () => {
					for (const relay of relays) relay?.stop();
				},
			};
		},
		tick: async () => {
			await submitLiveClip(store, tools, job, recorder, signal);
			const command = store.db
				.query<{ id: string }, [string]>(
					"SELECT id FROM live_commands WHERE job_id=? AND kind='stop' AND state='queued' LIMIT 1",
				)
				.get(job.id);
			if (!command) return;
			store.db
				.query("UPDATE live_commands SET state='succeeded' WHERE id=?")
				.run(command.id);
			void session.stop();
		},
		now: Date.now,
		wait: abortableWait,
		publish: (state) => {
			const current = store.job(job.id);
			if (!current) return;
			const segments = recorder.buffer.segments;
			store.patchJob(job.id, {
				stage: state.note,
				checkpoint: {
					...current.checkpoint,
					duration: state.elapsed,
					live: {
						...state,
						segments: segments.length,
						videoClock: recorder.buffer.clock.state.clock,
						bufferSeconds: segments.length
							? segments.at(-1)!.end - segments[0]!.start
							: 0,
					},
				},
			});
		},
	});
	const handleAbort = () => {
		void session.stop("Paused for restart");
	};
	signal.addEventListener("abort", handleAbort, { once: true });
	try {
		signal.throwIfAborted();
		if (job.checkpoint.resumeLive) {
			store.patchJob(job.id, { checkpoint: { ...job.checkpoint, resumeLive: false } });
			await session.resume();
		} else await session.start();
		if (!signal.aborted) {
			await session.finish();
			store.patchJob(job.id, { state: "succeeded", progress: 100 });
		}
	} finally {
		signal.removeEventListener("abort", handleAbort);
		await session.stop(signal.aborted ? "Paused for restart" : "Recording finished");
	}
};
