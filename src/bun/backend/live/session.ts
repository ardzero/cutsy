import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { atomicJson, readJson, recordingCommand } from "./capture";
import { LiveRecorder } from "./recorder";
import { LiveAudio } from "./audio";
import type { liveMetadata } from "./resolve";

const stateSchema = z.object({
	part: z.number().int().nonnegative(),
	status: z.enum(["idle", "recording", "stopped", "finished"]),
	note: z.string(),
	failures: z.number().int().nonnegative(),
	troubleSince: z.number().nullable(),
	startedAt: z.number().optional(),
	savedAt: z.number().optional(),
	restarts: z.number().int().nonnegative().default(0),
});
export interface SessionDependencies {
	resolve(signal: AbortSignal): Promise<ReturnType<typeof liveMetadata>>;
	consume(pcm: Buffer, sampleStart: number): Promise<void>;
	prepare(
		urls: string[],
		signal: AbortSignal,
	): Promise<{ urls: string[]; close(): Promise<void> }>;
	wait(milliseconds: number, signal: AbortSignal): Promise<void>;
	now(): number;
	tick?(): Promise<void>;
	bufferMinutes?: number;
	maxHours?: number;
	waiting?(): { start: number; hasSource: boolean }[];
	publish(state: { status: string; note: string; elapsed: number }): void;
}

/** One session owns recording transitions. Analysis consumers must commit before returning. */
export class LiveSession {
	private state: z.infer<typeof stateSchema>;
	private controller: AbortController | null = null;
	private task: Promise<void> | null = null;
	constructor(
		readonly recorder: LiveRecorder,
		readonly ffmpeg: string,
		readonly dependencies: SessionDependencies,
	) {
		mkdirSync(recorder.directory, { recursive: true });
		const raw = readJson(join(recorder.directory, "session.json"));
		this.state =
			raw === null
				? {
						part: 0,
						status: "idle",
						note: "Ready",
						failures: 0,
						troubleSince: null,
						restarts: 0,
					}
				: stateSchema.parse(raw);
		// A committed spawn intent can be ahead of the session checkpoint after a crash.
		for (const name of readdirSync(recorder.directory)) {
			const match = /^p(\d+)\.csv$/.exec(name);
			if (match) this.state.part = Math.max(this.state.part, Number(match[1]));
		}
	}
	private save(elapsed = this.recorder.buffer.clock.state.clock) {
		this.state.savedAt = this.dependencies.now();
		atomicJson(join(this.recorder.directory, "session.json"), this.state);
		this.dependencies.publish({
			status: this.state.status,
			note: this.state.note,
			elapsed,
		});
	}
	get recovery() {
		return {
			historical: this.state.savedAt !== undefined,
			recent:
				this.state.savedAt !== undefined &&
				this.dependencies.now() - this.state.savedAt < 30 * 60000,
			rebuildable:
				this.state.part > 0 &&
				readJson(join(this.recorder.directory, "audio.json")) !== null,
			exhausted: this.state.restarts > 6,
		};
	}
	resume() {
		if (this.task) return this.task;
		this.state.status = "idle";
		this.state.failures = 0;
		this.state.troubleSince = null;
		this.save();
		return this.start();
	}
	start() {
		if (this.task) return this.task;
		if (this.state.status === "finished") throw Error("Recording is finished");
		const expired =
			this.state.savedAt !== undefined &&
			this.dependencies.now() - this.state.savedAt >= 30 * 60000;
		this.state.startedAt ??= this.dependencies.now();
		this.controller = new AbortController();
		this.state.status = "recording";
		this.state.note = "Recording";
		this.save();
		this.task = this.ingest(this.controller.signal, expired).finally(() => {
			this.task = null;
		});
		return this.task;
	}
	async stop(note = "Stopped by you") {
		if (this.state.status !== "finished") {
			this.state.status = "stopped";
			this.state.note = note;
		}
		this.save();
		this.controller?.abort();
		await this.task;
		await this.recorder.stop();
	}
	async finish() {
		await this.stop("Recording finished");
		this.state.status = "finished";
		this.save();
	}
	private async ingest(signal: AbortSignal, expired = false) {
		const audio = new LiveAudio(this.recorder.directory, Math.max(1, this.state.part));
		try {
			let attached = await this.recorder.recover();
			await audio.follow(this.dependencies.consume);
			while (audio.part < this.state.part) {
				audio.beginPart(audio.part + 1);
				await audio.follow(this.dependencies.consume);
			}
			if (expired && !attached) {
				await this.recorder.stop();
				this.state.note = "Recording recovery window expired";
				this.state.status = "stopped";
				return;
			}
			while (!signal.aborted) {
				let relay: Awaited<ReturnType<SessionDependencies["prepare"]>> | null = null;
				try {
					if (!attached) {
						const info = await this.dependencies.resolve(signal);
						signal.throwIfAborted();
						relay = await this.dependencies.prepare(info.urls, signal);
						signal.throwIfAborted();
						this.state.part++;
						if (this.state.part > audio.part) audio.beginPart(this.state.part);
						this.recorder.buffer.clock.state.clock = Math.max(
							this.recorder.buffer.clock.state.clock,
							audio.samples / 16000,
						);
						this.save();
						await this.recorder.start(
							recordingCommand(this.ffmpeg, relay.urls, this.state.part),
						);
					}
					attached = false;
					let bytes = 0;
					while (!signal.aborted) {
						if (
							this.dependencies.now() - this.state.startedAt! >
							(this.dependencies.maxHours ?? Infinity) * 3600000
						) {
							this.state.status = "stopped";
							this.state.note = "Maximum recording hours reached";
							return;
						}
						bytes += await audio.follow(this.dependencies.consume);
						const status = await this.recorder.tick(
							this.dependencies.bufferMinutes ?? 20,
							this.dependencies.waiting?.() ?? [],
						);
						await this.dependencies.tick?.();
						audio.trim(
							Math.max(
								0,
								audio.samples - (this.dependencies.bufferMinutes ?? 30) * 60 * 16000,
							),
						);
						if (status === "low-disk") throw Error("Recording stopped: low disk space");
						this.state.troubleSince = null;
						if (this.state.status === "recording") this.state.note = "Recording";
						this.save(audio.samples / 16000);
						if (status !== "recording") break;
						await this.dependencies.wait(500, signal);
					}
					await this.recorder.stop();
					bytes += await audio.follow(this.dependencies.consume);
					this.state.failures = bytes > 640000 ? 0 : this.state.failures + 1;
					if (!signal.aborted)
						this.state.restarts = bytes > 1920000 ? 0 : this.state.restarts + 1;
					if (this.state.restarts > 6) {
						this.state.note = "Recorder recovery exhausted";
						this.state.status = "stopped";
						break;
					}
				} catch (error) {
					if (signal.aborted) break;
					this.state.failures++;
					this.state.troubleSince ??= this.dependencies.now();
					this.state.note =
						"Recording, but clips are held up: the sound of the stream could not be read";
					this.save();
					if (
						this.state.failures >= 3 ||
						this.dependencies.now() - this.state.troubleSince > 300000
					)
						throw error;
				} finally {
					await this.recorder.stop();
					await relay?.close();
				}
				await this.dependencies.wait(this.state.restarts > 0 ? 30000 : 3000, signal);
			}
		} catch (error) {
			if (!signal.aborted) throw error;
		} finally {
			await this.recorder.stop();
			await audio.follow(this.dependencies.consume);
			if (this.state.status === "recording") {
				this.state.status = "stopped";
				this.state.note = "Stream ended";
			}
			this.save();
		}
	}
}
