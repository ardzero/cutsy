import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LiveSession, type SessionDependencies } from "../src/bun/backend/live/session";
import { LiveRecorder } from "../src/bun/backend/live/recorder";

test("stop during stream resolution prevents spawning and finish is durable", async () => {
	const directory = mkdtempSync(join(tmpdir(), "cutsy-session-"));
	let resolved!: () => void;
	const resolving = new Promise<void>((resolve) => {
		resolved = resolve;
	});
	let release!: () => void;
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	let spawns = 0;
	const recorder = new LiveRecorder(
		directory,
		{
			spawn: async () => {
				spawns++;
				throw Error("unexpected spawn");
			},
			inspect: async () => null,
			signal: () => {},
			wait: async () => {},
		},
		async () => 6,
	);
	const dependencies: SessionDependencies = {
		resolve: async () => {
			resolved();
			await released;
			return {
				urls: ["https://local.test/video"],
				title: "fixture",
				id: "1",
				uploader: "fixture",
			};
		},
		consume: async () => {},
		prepare: async (urls) => ({ urls, close: async () => {} }),
		wait: async () => {},
		now: () => 1000,
		publish: () => {},
	};
	try {
		const session = new LiveSession(recorder, "ffmpeg", dependencies);
		const running = session.start();
		await resolving;
		const stopping = session.stop();
		release();
		await Promise.all([running, stopping]);
		expect(spawns).toBe(0);
		await session.finish();
		expect(() => new LiveSession(recorder, "ffmpeg", dependencies).start()).toThrow(
			"finished",
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("expired historical recording drains without resolving a new stream", async () => {
	const directory = mkdtempSync(join(tmpdir(), "cutsy-expired-"));
	try {
		const { atomicJson } = await import("../src/bun/backend/live/capture");
		atomicJson(join(directory, "session.json"), {
			part: 0,
			status: "stopped",
			note: "restart",
			failures: 0,
			troubleSince: null,
			savedAt: 1000,
			startedAt: 0,
		});
		let resolves = 0;
		const recorder = new LiveRecorder(
			directory,
			{
				spawn: async () => {
					throw Error("unexpected spawn");
				},
				inspect: async () => null,
				signal: () => {},
				wait: async () => {},
			},
			async () => 6,
		);
		const session = new LiveSession(recorder, "ffmpeg", {
			resolve: async () => {
				resolves++;
				throw Error("unexpected resolution");
			},
			consume: async () => {},
			prepare: async (urls) => ({ urls, close: async () => {} }),
			wait: async () => {},
			now: () => 1801000,
			publish: () => {},
		});
		await session.start();
		expect(resolves).toBe(0);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("seven short recorder deaths exhaust six delayed restarts on a fake clock", async () => {
	const directory = mkdtempSync(join(tmpdir(), "cutsy-restarts-"));
	try {
		let now = 0;
		let starts = 0;
		const waits: number[] = [];
		const recorder = {
			directory,
			buffer: { clock: { state: { clock: 0 } } },
			recover: async () => false,
			start: async () => {
				starts++;
			},
			tick: async () => "ended",
			stop: async () => {},
		} as unknown as LiveRecorder;
		const session = new LiveSession(recorder, "ffmpeg", {
			resolve: async () => ({
				urls: ["https://local.test/video"],
				title: "fixture",
				id: "1",
				uploader: "fixture",
			}),
			consume: async () => {},
			prepare: async (urls) => ({ urls, close: async () => {} }),
			wait: async (milliseconds) => {
				waits.push(milliseconds);
				now += milliseconds;
			},
			now: () => now,
			publish: () => {},
		});
		await session.start();
		expect(starts).toBe(7);
		expect(waits).toEqual(Array(6).fill(30000));
		expect(session.recovery.exhausted).toBe(true);
		const rebuilt = new LiveSession(recorder, "ffmpeg", {
			resolve: async () => {
				throw Error("unexpected");
			},
			consume: async () => {},
			prepare: async (urls) => ({ urls, close: async () => {} }),
			wait: async () => {},
			now: () => now,
			publish: () => {},
		});
		expect(rebuilt.recovery.exhausted).toBe(true);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
