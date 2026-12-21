import { randomUUID } from "node:crypto";
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	readdirSync,
	readSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { RollingBuffer, belowDiskReserve } from "./buffer";
import type { liveMetadata } from "./resolve";

export interface ProcessIdentity {
	pid: number;
	started: string;
	marker: string;
}

export interface CaptureDriver {
	spawn(command: string[], cwd: string, marker: string): Promise<ProcessIdentity>;
	inspect(pid: number): Promise<ProcessIdentity | null>;
	find?(marker: string): Promise<ProcessIdentity[]>;
	signal(pid: number, signal: "SIGTERM" | "SIGKILL"): void;
	wait(milliseconds: number): Promise<void>;
}

export const atomicJson = (path: string, value: unknown) => {
	const tmp = `${path}.${randomUUID()}.tmp`;
	writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
	renameSync(tmp, path);
};

export const readJson = (path: string): unknown => {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return null;
	}
};

export const sameProcess = (expected: ProcessIdentity, actual: ProcessIdentity | null) =>
	actual !== null &&
	expected.pid === actual.pid &&
	expected.started === actual.started &&
	expected.marker.length > 0 &&
	expected.marker === actual.marker;

/** Identity is rechecked before every signal, including escalation after a PID reuse. */
export class OwnedCapture {
	constructor(
		readonly identity: ProcessIdentity,
		private readonly driver: CaptureDriver,
	) {}

	async alive() {
		return sameProcess(this.identity, await this.driver.inspect(this.identity.pid));
	}

	async stop() {
		if (!(await this.alive())) return;
		this.driver.signal(this.identity.pid, "SIGTERM");
		await this.driver.wait(5000);
		if (await this.alive()) this.driver.signal(this.identity.pid, "SIGKILL");
	}

	static async start(command: string[], cwd: string, driver: CaptureDriver) {
		mkdirSync(cwd, { recursive: true });
		const marker = randomUUID();
		atomicJson(join(cwd, "capture.json"), { marker, state: "starting" });
		const identity = await driver.spawn(command, cwd, marker);
		if (
			identity.marker !== marker ||
			!identity.started ||
			!Number.isSafeInteger(identity.pid) ||
			identity.pid <= 0
		)
			throw Error("Recorder process identity unavailable");
		atomicJson(join(cwd, "capture.json"), { ...identity, state: "recording" });
		return new OwnedCapture(identity, driver);
	}
}

export const nativeCaptureDriver: CaptureDriver = {
	async spawn(command, cwd, marker) {
		const idx = command.indexOf("-map");
		if (idx < 1 || !/ffmpeg(?:\.exe)?$/.test(command[0] ?? ""))
			throw Error("Capture requires a recording ffmpeg command");
		const marked = [
			...command.slice(0, idx),
			"-metadata",
			`CUTSY_CAPTURE_MARKER=${marker}`,
			...command.slice(idx),
		];
		const child = Bun.spawn(marked, {
			cwd,
			stdin: "ignore",
			stdout: "ignore",
			stderr: Bun.file(join(cwd, "capture.log")),
			env: { ...process.env, CUTSY_CAPTURE_MARKER: marker },
		});
		const identity = await this.inspect(child.pid);
		if (!identity || identity.marker !== marker) {
			child.kill();
			await child.exited;
			throw Error("Unable to establish recorder identity");
		}
		return identity;
	},
	async inspect(pid) {
		if (!Number.isSafeInteger(pid) || pid <= 0 || process.platform === "win32")
			return null;
		const child = Bun.spawn(
			["/bin/ps", "ww", "-p", String(pid), "-o", "lstart=", "-o", "command="],
			{ stdout: "pipe", stderr: "ignore", env: { ...process.env, LC_ALL: "C" } },
		);
		const output = await new Response(child.stdout).text();
		if ((await child.exited) !== 0) return null;
		const m = output
			.trim()
			.match(/^(.{24})\s+.*(?:^|\s)CUTSY_CAPTURE_MARKER=([a-f0-9-]{36})(?:\s|$)/);
		return m ? { pid, started: m[1]!, marker: m[2]! } : null;
	},
	async find(marker) {
		if (!/^[a-f0-9-]{36}$/.test(marker)) throw Error("Invalid capture marker");
		if (process.platform === "win32") return [];
		const child = Bun.spawn(["/bin/ps", "-axo", "pid="], {
			stdout: "pipe",
			stderr: "pipe",
		});
		const output = await new Response(child.stdout).text();
		if ((await child.exited) !== 0) throw Error("Cannot enumerate recorder processes");
		const out: ProcessIdentity[] = [];
		for (const v of output.trim().split(/\s+/)) {
			const id = await this.inspect(Number(v));
			if (id?.marker === marker) out.push(id);
		}
		return out;
	},
	signal: (pid, sig) => {
		try {
			process.kill(pid, sig);
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
		}
	},
	wait: (ms) => Bun.sleep(ms),
};

export const recordingCommand = (ffmpeg: string, urls: string[], part: number) => {
	if (!urls.length || urls.length > 2 || !Number.isSafeInteger(part) || part < 1)
		throw Error("Invalid recording inputs");
	const prefix = `p${String(part).padStart(2, "0")}`;
	const audio = urls.length > 1 ? "1:a:0" : "0:a:0";
	return [
		ffmpeg,
		"-nostdin",
		"-v",
		"error",
		...urls.flatMap((u) => [
			...(u.includes(".m3u8") ? ["-live_start_index", "-1"] : []),
			"-i",
			u,
		]),
		"-map",
		"0:v:0",
		"-map",
		audio,
		"-c",
		"copy",
		"-f",
		"segment",
		"-segment_time",
		"6",
		"-segment_atclocktime",
		"1",
		"-reset_timestamps",
		"1",
		"-segment_format",
		"mpegts",
		"-segment_list",
		`${prefix}.csv`,
		"-segment_list_type",
		"csv",
		`${prefix}_%05d.ts`,
		"-map",
		audio,
		"-vn",
		"-ac",
		"1",
		"-ar",
		"16000",
		"-c:a",
		"pcm_s16le",
		"-f",
		"segment",
		"-segment_time",
		"6",
		"-segment_format",
		"s16le",
		"-segment_format_options",
		"flush_packets=1",
		`${prefix}_a%05d.pcm`,
	];
};

const identitySchema = z.object({
	pid: z.number().int().positive(),
	started: z.string().min(1),
	marker: z.string().uuid(),
	state: z.literal("recording"),
});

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
				const rec = { ...matches[0], state: "recording" };
				saved = identitySchema.safeParse(rec);
				if (saved.success) atomicJson(join(this.directory, "capture.json"), rec);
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

const audioStateSchema = z.object({
	part: z.number().int().positive(),
	index: z.number().int().nonnegative(),
	offset: z
		.number()
		.int()
		.nonnegative()
		.refine((v) => v % 2 === 0),
	samples: z.number().int().nonnegative(),
	files: z.array(
		z.object({
			name: z.string().regex(/^p\d+_a\d+\.pcm$/),
			start: z.number().int().nonnegative(),
		}),
	),
});

export class LiveAudio {
	private state: z.infer<typeof audioStateSchema>;

	constructor(
		readonly directory: string,
		part = 1,
	) {
		const raw = readJson(join(directory, "audio.json"));
		this.state =
			raw === null
				? audioStateSchema.parse({ part, index: 0, offset: 0, samples: 0, files: [] })
				: audioStateSchema.parse(raw);
	}

	get samples() {
		return this.state.samples;
	}
	get part() {
		return this.state.part;
	}

	beginPart(part: number) {
		if (!Number.isSafeInteger(part) || part <= this.state.part)
			throw Error("Invalid next audio part");
		this.state.part = part;
		this.state.index = 0;
		this.state.offset = 0;
		atomicJson(join(this.directory, "audio.json"), this.state);
	}

	private name(index: number) {
		return `p${String(this.state.part).padStart(2, "0")}_a${String(index).padStart(5, "0")}.pcm`;
	}

	async follow(consume: (pcm: Buffer, sampleStart: number) => Promise<void>) {
		let bytes = 0;
		const chunk = Buffer.allocUnsafe(32000);
		for (;;) {
			const name = this.name(this.state.index);
			const path = join(this.directory, name);
			const more = existsSync(join(this.directory, this.name(this.state.index + 1)));
			if (!existsSync(path)) return bytes;
			const fd = openSync(path, "r");
			let dirty = false;
			try {
				for (;;) {
					const len = readSync(fd, chunk, 0, chunk.length, this.state.offset);
					const whole = len - (len % 2);
					if (!whole) break;
					await consume(Buffer.from(chunk.subarray(0, whole)), this.state.samples);
					if (!this.state.files.some((f) => f.name === name))
						this.state.files.push({ name, start: this.state.samples });
					this.state.offset += whole;
					this.state.samples += whole / 2;
					bytes += whole;
					dirty = true;
				}
			} finally {
				closeSync(fd);
				if (dirty) atomicJson(join(this.directory, "audio.json"), this.state);
			}
			if (!more) return bytes;
			this.state.index++;
			this.state.offset = 0;
			atomicJson(join(this.directory, "audio.json"), this.state);
		}
	}

	trim(savedSample: number) {
		if (
			!Number.isSafeInteger(savedSample) ||
			savedSample < 0 ||
			savedSample > this.state.samples
		)
			throw Error("Invalid saved audio position");
		while (this.state.files.length > 1 && this.state.files[1]!.start <= savedSample) {
			const path = join(this.directory, this.state.files.shift()!.name);
			if (existsSync(path)) unlinkSync(path);
		}
		atomicJson(join(this.directory, "audio.json"), this.state);
	}
}

const sessionStateSchema = z.object({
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

export class LiveSession {
	private state: z.infer<typeof sessionStateSchema>;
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
				: sessionStateSchema.parse(raw);
		for (const name of readdirSync(recorder.directory)) {
			const m = /^p(\d+)\.csv$/.exec(name);
			if (m) this.state.part = Math.max(this.state.part, Number(m[1]));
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
		return (this.task = this.ingest(this.controller.signal, expired).finally(() => {
			this.task = null;
		}));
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
