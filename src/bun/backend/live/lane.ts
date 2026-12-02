import { LiveAnalysis } from "./analysis";
import { Speech } from "../speech";
import { AIClient } from "../ai";
import { verificationFetch } from "../ai/verification";
import { followChat } from "./chat";
import { ChatSignals } from "./chat-signals";
import { nativeChatTransport, chatTarget } from "./chat-transport";
import { verificationLiveSource } from "./verification";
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
	const chat = new ChatSignals();
	const chatController = new AbortController();
	let chatTask: Promise<void> | undefined;
	let chatOnline = false;
	let audioSeconds = 0;
	const startChat = (videoId?: string) => {
		if (chatTask || chatController.signal.aborted) return;
		const target = chatTarget(job.source, videoId);
		if (!target) return;
		chatTask = followChat(
			target.platform,
			target.channel,
			chat,
			nativeChatTransport(),
			() => audioSeconds,
			chatController.signal,
			(connected) => {
				chatOnline = connected;
			},
		);
	};
	const recorder = new LiveRecorder(
		directory,
		nativeCaptureDriver,
		async (path) => (await media.probe(path, signal)).duration,
	);
	const analysis = new LiveAnalysis(
		store,
		job,
		new Speech(tools, media),
		new AIClient(store, verificationFetch(store.root) ?? fetch),
		chat,
		directory,
		signal,
	);
	const session = new LiveSession(recorder, tools.path("ffmpeg"), {
		resolve: async (recordingSignal) => {
			const local = verificationLiveSource(store, job.source);
			const info = local
				? {
						urls: [local],
						title: "Growing HLS fixture",
						id: job.id,
						uploader: "Verifier",
					}
				: await resolveLive(media, job.source, 720, recordingSignal);
			startChat(info.id);
			store.patchJob(job.id, { title: info.title || job.title });
			return info;
		},
		// Manual clips hear the retained source through Pipeline.prepare. Persist the
		// audio clock before LiveAudio advances its durable read position.
		consume: async (pcm, sampleStart) => {
			await analysis.consume(pcm, sampleStart);
			audioSeconds = (sampleStart + pcm.length / 2) / 16000;
			let sum = 0;
			for (let offset = 0; offset < pcm.length; offset += 2)
				sum += (pcm.readInt16LE(offset) / 32768) ** 2;
			store.set(`internal.liveAudio.${job.id}`, {
				samples: sampleStart + pcm.length / 2,
				level: 20 * Math.log10(Math.sqrt(sum / (pcm.length / 2) + 1e-10)),
			});
		},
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
			try {
				await analysis.tick();
			} catch (error) {
				if (signal.aborted) throw error;
				store.set(`internal.liveAnalysisError.${job.id}`, String(error).slice(-300));
			}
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
						chatOnline,
						chatMessages: chat.total,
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
		chatController.abort();
		await chatTask;
		signal.removeEventListener("abort", handleAbort);
		await session.stop(signal.aborted ? "Paused for restart" : "Recording finished");
	}
};
