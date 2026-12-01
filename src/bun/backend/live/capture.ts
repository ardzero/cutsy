import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync, renameSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
	const temporary = `${path}.${randomUUID()}.tmp`;
	writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
	renameSync(temporary, path);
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
		// Intent survives a crash between spawn and identity persistence. Unknown PIDs are never killed.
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

/** macOS ps exposes kernel start time and our own output metadata marker. */
export const nativeCaptureDriver: CaptureDriver = {
	async spawn(command, cwd, marker) {
		const outputIndex = command.indexOf("-map");
		if (outputIndex < 1 || !/ffmpeg(?:\.exe)?$/.test(command[0] ?? ""))
			throw Error("Capture requires a recording ffmpeg command");
		const markedCommand = [
			...command.slice(0, outputIndex),
			"-metadata",
			`CUTSY_CAPTURE_MARKER=${marker}`,
			...command.slice(outputIndex),
		];
		const child = Bun.spawn(markedCommand, {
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
		if (!Number.isSafeInteger(pid) || pid <= 0) return null;
		const child = Bun.spawn(
			["/bin/ps", "ww", "-p", String(pid), "-o", "lstart=", "-o", "command="],
			{ stdout: "pipe", stderr: "ignore", env: { ...process.env, LC_ALL: "C" } },
		);
		const output = await new Response(child.stdout).text();
		if ((await child.exited) !== 0) return null;
		const match = output
			.trim()
			.match(/^(.{24})\s+.*(?:^|\s)CUTSY_CAPTURE_MARKER=([a-f0-9-]{36})(?:\s|$)/);
		return match ? { pid, started: match[1]!, marker: match[2]! } : null;
	},
	async find(marker) {
		if (!/^[a-f0-9-]{36}$/.test(marker)) throw Error("Invalid capture marker");
		const child = Bun.spawn(["/bin/ps", "-axo", "pid="], {
			stdout: "pipe",
			stderr: "pipe",
		});
		const output = await new Response(child.stdout).text();
		if ((await child.exited) !== 0) throw Error("Cannot enumerate recorder processes");
		const identities: ProcessIdentity[] = [];
		for (const value of output.trim().split(/\s+/)) {
			const identity = await this.inspect(Number(value));
			if (identity?.marker === marker) identities.push(identity);
		}
		return identities;
	},
	signal: (pid, signal) => {
		try {
			process.kill(pid, signal);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
		}
	},
	wait: (milliseconds) => Bun.sleep(milliseconds),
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
		...urls.flatMap((url) => [
			...(url.includes(".m3u8") ? ["-live_start_index", "-1"] : []),
			"-i",
			url,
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
