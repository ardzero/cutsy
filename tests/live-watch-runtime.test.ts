import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../src/bun/backend/store";
import { WatchRuntime } from "../src/bun/backend/live/watch-runtime";
import type { Tools } from "../src/bun/backend/tools";
import type { Profiles } from "../src/bun/backend/profiles";
test("worker watch consumes creator check-now and queues a stop when offline", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-watch-runtime-")),
		store = new Store(root);
	let live = true,
		now = 0;
	try {
		const runtime = new WatchRuntime(
			store,
			{} as Tools,
			{ liveShared: async () => ({ live }) } as unknown as Profiles,
			() => now,
		);
		const creator = runtime.creators.create({
			name: "fixture",
			channel: "https://twitch.tv/fixture",
			channels: { twitch: "https://twitch.tv/fixture" },
			auto_watch: true,
		});
		runtime.watcher.actions.preflight = async () => {};
		runtime.signals.publish(creator.id, true);
		await runtime.tick(new AbortController().signal);
		const jobs = store.jobs();
		expect(jobs).toHaveLength(1);
		expect(jobs[0]!.options.creatorId).toBe(creator.id);
		expect(runtime.signals.pending()).toHaveLength(0);
		store.patchJob(jobs[0]!.id, { state: "running" });
		live = false;
		now = 30000;
		await runtime.tick(new AbortController().signal);
		expect(
			store.db.query("SELECT kind FROM live_commands WHERE job_id=?").get(jobs[0]!.id),
		).toEqual({ kind: "stop" });
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
