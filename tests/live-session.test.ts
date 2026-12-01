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
