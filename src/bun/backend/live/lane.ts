import { LiveAnalysis } from "./analysis";
import { Speech } from "../speech";
import { AIClient } from "../ai";
import { verificationFetch } from "../ai/verification";
import { followChat } from "./chat";
import { ChatSignals } from "./chat-signals";
import { nativeChatTransport, chatTarget } from "./chat-transport";
import { verificationLiveSource, verificationLiveAutomation } from "./verification";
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
import { recoverRecording } from "./recovery";
import { activeFor } from "./settings";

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
		if (
			chatTask ||
			chatController.signal.aborted ||
			verificationLiveAutomation(store, job.source)
		)
			return;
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
	const automate = verificationLiveAutomation(store, job.source);
	if (automate) {
		for (let second = 0; second < 30; second++) chat.add(second, "fixture-person");
	}
	let fixtureSeconds = 0;
	const fixtureSpeech = {
		transcribe: async (_source: string, _folder: string, duration: number) => {
			fixtureSeconds += duration;
			return Array.from({ length: 12 }, (_, i) => ({
				w:
					i === 0 && fixtureSeconds >= 15 ? "clip" : i % 4 === 3 ? "fixture." : "fixture",
				s: (i * duration) / 12,
				e: ((i + 1) * duration) / 12,
			}));
		},
	} as unknown as Speech;
	const fixtureAI = {
		generate: async (_prompt: string, _schema: unknown, purpose: string) =>
			purpose.includes("reaction")
				? [{ start: 0, end: 30, score: 95, reason: "Fixture reaction" }]
				: [
						{
							start: 0,
							end: 12,
							score: 95,
							title: "Fixture automatic clip",
							category: "other",
							reason: "Fixture words",
						},
						{
							start: 14,
							end: 27,
							score: 94,
							title: "Second fixture automatic clip",
							category: "other",
							reason: "Second fixture words",
						},
					],
	} as unknown as AIClient;
	const speech = automate ? fixtureSpeech : new Speech(tools, media);
	const ai = automate
		? fixtureAI
		: new AIClient(store, verificationFetch(store.root) ?? fetch);
	const analysis = new LiveAnalysis(store, job, speech, ai, chat, directory, signal);
	let resolved: Awaited<ReturnType<typeof resolveLive>> | undefined;
	const resolveSource = async (recordingSignal: AbortSignal) => {
		const local = verificationLiveSource(store, job.source);
		return local
			? { urls: [local], title: "Growing HLS fixture", id: job.id, uploader: "Verifier" }
			: resolveLive(media, job.source, 720, recordingSignal);
	};
	const session = new LiveSession(recorder, tools.path("ffmpeg"), {
		resolve: async (recordingSignal) => {
			const info = resolved ?? (await resolveSource(recordingSignal));
			resolved = undefined;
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
			await submitLiveClip(store, tools, job, recorder, signal, false, { speech, ai });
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
		bufferMinutes:
			(store.job(job.id)?.checkpoint.liveSettings as { buffer_min?: number } | undefined)
				?.buffer_min ?? 20,
		maxHours:
			store.get<number>("live.maxHours", 0) > 0
				? store.get<number>("live.maxHours", 0)
				: Infinity,
		waiting: () =>
			store.db
				.query<{ id: string }, [string]>(
					"SELECT id FROM live_commands WHERE job_id=? AND kind='clip' AND state='queued'",
				)
				.all(job.id)
				.map(({ id }) => ({
					start: store.get<{ start: number }>(`internal.livePick.${id}`, { start: 0 })
						.start,
					hasSource: false,
				})),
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
						verdicts: store
							.get<object[]>(`internal.liveVerdicts.${job.id}`, [])
							.slice()
							.reverse(),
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
	const drain = async () => {
		await analysis.finish().catch((error) => {
			signal.throwIfAborted();
			store.set(`internal.liveAnalysisError.${job.id}`, String(error).slice(-300));
		});
		const waiting =
			store.db
				.query<{ count: number }, [string]>(
					"SELECT COUNT(*) AS count FROM live_commands WHERE job_id=? AND kind='clip' AND state='queued'",
				)
				.get(job.id)?.count ?? 0;
		for (let index = 0; index < waiting; index++)
			await submitLiveClip(store, tools, job, recorder, signal, true, { speech, ai });
		await session.finish();
		store.patchJob(job.id, { state: "succeeded", progress: 100 });
	};
	const recover = async (canResume: boolean) =>
		recoverRecording(
			{
				wait: abortableWait,
				allowed: () => {
					if (
						store.db
							.query(
								"SELECT id FROM live_commands WHERE job_id=? AND kind='stop' AND state='queued'",
							)
							.get(job.id)
					)
						return false;
					const id = job.options.creatorId;
					if (!id) return true;
					const active = activeFor(store, id);
					return !!store.entity(id) && (!active || active.id === job.id);
				},
				resolve: async () => {
					resolved = await resolveSource(signal);
				},
				resume: async () => canResume,
				finish: drain,
				fresh: async () => {
					store.db.transaction(() => {
						const current = store.job(job.id)!;
						if (current.checkpoint.replacementLive) return;
						if (job.options.creatorId && activeFor(store, job.options.creatorId)) return;
						const next = store.createJob(job.source, "live", current.options, job.title);
						store.patchJob(job.id, {
							checkpoint: { ...current.checkpoint, replacementLive: next.id },
						});
					})();
				},
			},
			signal,
		);
	const handleAbort = () => {
		void session.stop("Paused for restart");
	};
	signal.addEventListener("abort", handleAbort, { once: true });
	try {
		signal.throwIfAborted();
		startChat();
		const recovery = session.recovery;
		if (job.checkpoint.resumeLive) {
			store.patchJob(job.id, { checkpoint: { ...job.checkpoint, resumeLive: false } });
			await session.resume();
		} else if (recovery.historical) {
			// A surviving owned recorder can be attached without a network preflight.
			const attached = await recorder.recover();
			if (
				!attached &&
				(await recover(
					recovery.recent && recovery.rebuildable && !recovery.exhausted,
				)) !== "resumed"
			)
				return;
			await session.start();
		} else await session.start();
		if (!signal.aborted) {
			if (session.recovery.exhausted) await recover(false);
			else await drain();
		}
	} finally {
		chatController.abort();
		await chatTask;
		signal.removeEventListener("abort", handleAbort);
		await session.stop(signal.aborted ? "Paused for restart" : "Recording finished");
	}
};
