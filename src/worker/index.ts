import { WatchRuntime } from "../bun/backend/live/watch";
import { runLive } from "../bun/backend/live/lane";
import { usageContext } from "../bun/backend/maintenance";
import { cpus } from "node:os";
import { AIClient } from "../bun/backend/ai";
import { Store } from "../bun/backend/store";
import { Tools, loadManifest } from "../bun/backend/tools";
import { Pipeline } from "../bun/backend/pipeline";
import { LoadMonitor, canAdmit } from "../bun/backend/load";
import type { Job } from "../shared/model";
const root = process.env.CUTSY_DATA,
	manifest = process.env.CUTSY_MANIFEST;
if (!root || !manifest)
	throw new Error("Worker requires explicit workspace and pinned manifest");
const store = new Store(root),
	tools = new Tools(store, await loadManifest(manifest));
const load = new LoadMonitor(root);
const configuredWorkers = Number(process.env.CUTSY_JOB_WORKERS);
const maxWorkers =
	Number.isInteger(configuredWorkers) && configuredWorkers > 0
		? configuredWorkers
		: Math.max(2, cpus().length);
const watchController = new AbortController();
const watch = new WatchRuntime(store, tools);
let watchTask: Promise<void> | null = null;
const active = new Map<
	string,
	{ controller: AbortController; task: Promise<void>; kind: Job["kind"] }
>();
// Reconcile live lanes even when this worker alone was interrupted.
for (const job of store.jobs()) {
	if (job.kind !== "live" || job.state !== "running") continue;
	store.patchJob(job.id, { state: "queued", stage: "Recovering recording" });
}
let quitting = false,
	lastStart = 0;
const stop = () => {
	quitting = true;
	watchController.abort();
	for (const item of active.values())
		item.controller.abort(new DOMException("App is quitting", "AbortError"));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
const launch = (job: Job) => {
	const controller = new AbortController();
	const pipeline = new Pipeline(store, tools, new AIClient(store));
	const task = (async () => {
		await Promise.resolve();
		try {
			if (job.kind === "live") {
				await runLive(store, tools, job, controller.signal);
			} else
				await usageContext.run(
					{ creator: job.options.creatorId ?? undefined, where: job.title },
					() => pipeline.execute(job, controller.signal),
				);
		} catch (error) {
			const cancelled = store.job(job.id)?.state === "cancelled";
			store.patchJob(job.id, {
				state: quitting ? "queued" : cancelled ? "cancelled" : "failed",
				stage: quitting
					? "Paused for restart"
					: cancelled
						? "Cancelled"
						: "Needs attention",
				error: cancelled ? null : String(error),
			});
		} finally {
			active.delete(job.id);
		}
	})();
	active.set(job.id, { controller, task, kind: job.kind });
};
while (!quitting) {
	if (!watchTask && !store.get("paused", false))
		watchTask = watch
			.tick(watchController.signal)
			.catch((error) => {
				if (!watchController.signal.aborted)
					store.set("internal.watchError", String(error).slice(-300));
			})
			.finally(() => {
				watchTask = null;
			});
	const busy = load.busy();
	if (store.get("internal.loadBusy", false) !== busy) {
		store.set("internal.loadBusy", busy);
		store.bumpQueue();
	}
	for (const [id, item] of active)
		if (store.job(id)?.state === "cancelled")
			item.controller.abort(new DOMException("Cancelled", "AbortError"));
	if (!store.get("paused", false)) {
		const quick = [...active.values()].filter((item) => item.kind === "render").length;
		if (!quick) {
			const job = store.claim("quick");
			if (job) launch(job);
		}
		const heavy = [...active.values()].filter((item) => item.kind !== "render").length;
		if (canAdmit(heavy, lastStart, load.busy(), Date.now(), maxWorkers)) {
			const job = store.claim("heavy");
			if (job) {
				lastStart = Date.now();
				launch(job);
			}
		}
	}
	await Bun.sleep(200);
}
await Promise.allSettled([...active.values()].map((item) => item.task));
await watchTask;
store.close();
