import { test, expect } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	OwnedCapture,
	sameProcess,
	type CaptureDriver,
} from "../src/bun/backend/live/capture";
import { RollingBuffer, finalizedRows } from "../src/bun/backend/live/buffer";

test("recovery never signals a reused PID or foreign marker, including after escalation delay", async () => {
	const identity = { pid: 123, started: "original", marker: "owned" };
	let current = identity;
	const signals: string[] = [];
	const driver: CaptureDriver = {
		spawn: async () => identity,
		inspect: async () => current,
		signal: (_pid, signal) => {
			signals.push(signal);
		},
		wait: async () => {
			current = { ...identity, started: "reused" };
		},
	};
	await new OwnedCapture(identity, driver).stop();
	expect(signals).toEqual(["SIGTERM"]);
	await new OwnedCapture(identity, driver).stop();
	expect(signals).toHaveLength(1);
	expect(sameProcess(identity, { ...identity, marker: "foreign" })).toBe(false);
	expect(sameProcess(identity, null)).toBe(false);
});

test("buffer only indexes finalized CSV rows, survives restart and pins cross-boundary clips", async () => {
	const directory = mkdtempSync(join(tmpdir(), "cutsy-live-buffer-"));
	try {
		for (const name of ["p01_00000.ts", "p01_00001.ts", "p01_00002.ts"])
			writeFileSync(join(directory, name), "fixture");
		writeFileSync(
			join(directory, "p01.csv"),
			'"p01_00000.ts",0,6\np01_00001.ts,6,12\np01_00002.ts,12,',
		);
		const buffer = new RollingBuffer(directory);
		await buffer.scan(async () => 6);
		expect(buffer.segments).toHaveLength(2);
		const lease = buffer.lease(4, 10);
		buffer.retain(0);
		expect(buffer.segments).toHaveLength(2);
		const recovered = new RollingBuffer(directory);
		await recovered.scan(async () => 6);
		expect(recovered.clock.state.clock).toBe(12);
		expect(() => recovered.removePartials(false)).toThrow();
		recovered.removePartials(true);
		expect(existsSync(join(directory, "p01_00002.ts"))).toBe(false);
		lease.release();
		buffer.retain(0);
		expect(buffer.segments.map((segment) => segment.name)).toEqual(["p01_00001.ts"]);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("finalization rejects paths, malformed times and incomplete records", () => {
	expect(finalizedRows("../p01_000.ts,0,6\np01_000.ts,no,6\np01_001.ts,0,6")).toEqual([]);
});

test("incomplete spawn ownership fails closed without deleting partial footage", async () => {
	const { LiveRecorder } = await import("../src/bun/backend/live/recorder");
	const directory = mkdtempSync(join(tmpdir(), "cutsy-live-orphan-"));
	try {
		writeFileSync(
			join(directory, "capture.json"),
			JSON.stringify({ marker: crypto.randomUUID(), state: "starting" }),
		);
		writeFileSync(join(directory, "p01_00000.ts"), "partial");
		const driver: CaptureDriver = {
			spawn: async () => {
				throw Error("unexpected spawn");
			},
			inspect: async () => null,
			signal: () => {
				throw Error("unexpected signal");
			},
			wait: async () => {},
		};
		const recorder = new LiveRecorder(directory, driver, async () => 6);
		await expect(recorder.recover()).rejects.toThrow("ownership is incomplete");
		expect(existsSync(join(directory, "p01_00000.ts"))).toBe(true);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("low disk stops only the owned recorder before scanning final pieces", async () => {
	const { LiveRecorder } = await import("../src/bun/backend/live/recorder");
	const directory = mkdtempSync(join(tmpdir(), "cutsy-live-disk-"));
	let identity: { pid: number; started: string; marker: string } | null = null;
	const signals: string[] = [];
	try {
		const driver: CaptureDriver = {
			spawn: async (_command, _cwd, marker) => {
				identity = { pid: 123, started: "original", marker };
				return identity;
			},
			inspect: async () => identity,
			signal: (_pid, signal) => {
				signals.push(signal);
				identity = null;
			},
			wait: async () => {},
		};
		const recorder = new LiveRecorder(directory, driver, async () => 6);
		await recorder.start(["fixture"]);
		writeFileSync(join(directory, "p01_00000.ts"), "closed");
		writeFileSync(join(directory, "p01_00001.ts"), "partial");
		writeFileSync(join(directory, "p01.csv"), "p01_00000.ts,0,6\n");
		expect(await recorder.tick(20, [], true)).toBe("low-disk");
		expect(signals).toEqual(["SIGTERM"]);
		expect(recorder.buffer.segments).toHaveLength(1);
		expect(existsSync(join(directory, "p01_00001.ts"))).toBe(false);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("spawn intent reclaims exactly one marked orphan and persists its identity", async () => {
	const { LiveRecorder } = await import("../src/bun/backend/live/recorder");
	const directory = mkdtempSync(join(tmpdir(), "cutsy-orphan-reconcile-"));
	const marker = crypto.randomUUID();
	const identity = { pid: 456, started: "original", marker };
	try {
		writeFileSync(
			join(directory, "capture.json"),
			JSON.stringify({ marker, state: "starting" }),
		);
		writeFileSync(join(directory, "p01_00000.ts"), "writer still owns this");
		const driver: CaptureDriver = {
			spawn: async () => {
				throw Error("unexpected spawn");
			},
			inspect: async () => identity,
			find: async (requested) => (requested === marker ? [identity] : []),
			signal: () => {
				throw Error("unexpected signal");
			},
			wait: async () => {},
		};
		expect(await new LiveRecorder(directory, driver, async () => 6).recover()).toBe(true);
		expect(existsSync(join(directory, "p01_00000.ts"))).toBe(true);
		expect(
			await new LiveRecorder(
				directory,
				{ ...driver, find: undefined },
				async () => 6,
			).recover(),
		).toBe(true);
		writeFileSync(
			join(directory, "capture.json"),
			JSON.stringify({ marker, state: "starting" }),
		);
		await expect(
			new LiveRecorder(
				directory,
				{ ...driver, find: async () => [identity, { ...identity, pid: 789 }] },
				async () => 6,
			).recover(),
		).rejects.toThrow("Ambiguous");
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("audio follows whole samples across files and restart, trims only saved closed audio", async () => {
	const { LiveAudio } = await import("../src/bun/backend/live/audio");
	const directory = mkdtempSync(join(tmpdir(), "cutsy-audio-"));
	try {
		const first = join(directory, "p01_a00000.pcm");
		writeFileSync(first, Buffer.from([1, 2, 3]));
		const audio = new LiveAudio(directory);
		const chunks: number[][] = [];
		const consume = async (pcm: Buffer) => {
			chunks.push([...pcm]);
		};
		expect(await audio.follow(consume)).toBe(2);
		writeFileSync(first, Buffer.from([1, 2, 3, 4]));
		writeFileSync(join(directory, "p01_a00001.pcm"), Buffer.from([5, 6]));
		const recovered = new LiveAudio(directory);
		expect(await recovered.follow(consume)).toBe(4);
		expect(chunks).toEqual([
			[1, 2],
			[3, 4],
			[5, 6],
		]);
		recovered.trim(1);
		expect(existsSync(first)).toBe(true);
		recovered.trim(2);
		expect(existsSync(first)).toBe(false);
		expect(await new LiveAudio(directory).follow(consume)).toBe(0);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
