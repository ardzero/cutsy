import { join } from "node:path";
import { z } from "zod";
import { OwnedCapture, atomicJson, readJson, type CaptureDriver } from "./capture";
import { RollingBuffer, belowDiskReserve } from "./buffer";

const identitySchema = z.object({
	pid: z.number().int().positive(),
	started: z.string().min(1),
	marker: z.string().uuid(),
	state: z.literal("recording"),
});

/** A caller schedules ticks in its worker lane; no process-global timers or shared job state. */
export class LiveRecorder {
	readonly buffer: RollingBuffer;
	private capture: OwnedCapture | null = null;
	private stopping: Promise<void> | null = null;
	constructor(
		readonly directory: string,
		private readonly driver: CaptureDriver,
		private readonly duration: (path: string) => Promise<number>,
	) {
		this.buffer = new RollingBuffer(directory);
	}
	async recover() {
		const raw = readJson(join(this.directory, "capture.json"));
		let saved = identitySchema.safeParse(raw);
		const intent = z
			.object({ marker: z.string().uuid(), state: z.literal("starting") })
			.safeParse(raw);
		if (intent.success && this.driver.find) {
			const matches = await this.driver.find(intent.data.marker);
			if (matches.length > 1) throw Error("Ambiguous recorder ownership; preserve files");
			if (matches.length === 1) {
				const record = { ...matches[0], state: "recording" };
				saved = identitySchema.safeParse(record);
				if (saved.success) atomicJson(join(this.directory, "capture.json"), record);
			} else {
				await this.buffer.scan(this.duration);
				this.buffer.removePartials(true);
				return false;
			}
		}
		if (raw !== null && !saved.success)
			throw Error(
				"Recorder ownership is incomplete; preserve its files for reconciliation",
			);
		if (saved.success) {
			const candidate = new OwnedCapture(saved.data, this.driver);
			if (await candidate.alive()) this.capture = candidate;
		}
		await this.buffer.scan(this.duration);
		// Unknown or reused PIDs are deliberately left alone. Only our old writer's pieces are touched.
		if (!this.capture) this.buffer.removePartials(true);
		return this.capture !== null;
	}
	async start(command: string[]) {
		if (this.capture && (await this.capture.alive()))
			throw Error("Recorder already running");
		if (this.stopping) throw Error("Recorder is stopping");
		this.capture = await OwnedCapture.start(command, this.directory, this.driver);
	}
	async scan() {
		await this.buffer.scan(this.duration);
		return !!this.capture && (await this.capture.alive());
	}
	async tick(
		bufferMinutes: number,
		waiting: readonly { start: number; hasSource: boolean }[] = [],
		lowDisk = belowDiskReserve(this.directory),
	) {
		if (lowDisk) {
			await this.stop();
			return "low-disk" as const;
		}
		await this.buffer.scan(this.duration);
		this.buffer.retain(bufferMinutes, waiting);
		return this.capture && (await this.capture.alive())
			? ("recording" as const)
			: ("ended" as const);
	}
	async stop() {
		if (this.stopping) return this.stopping;
		this.stopping = (async () => {
			await this.capture?.stop();
			// SIGKILL delivery is asynchronous. Never inspect/delete a piece until the identity disappears.
			if (this.capture && (await this.capture.alive()))
				throw Error("Recorder has not exited yet");
			this.capture = null;
			await this.buffer.scan(this.duration);
			this.buffer.removePartials(true);
		})();
		try {
			await this.stopping;
		} finally {
			this.stopping = null;
		}
	}
}
