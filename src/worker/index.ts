import { WatchRuntime } from "../bun/backend/live/watch-runtime";
import { runLive } from "../bun/backend/live/lane";
import { usageContext } from "../bun/backend/usage";
import { cpus } from "node:os";
import { JobSources } from "../bun/backend/job-sources";
import { AIClient } from "../bun/backend/ai";
import { verificationFetch } from "../bun/backend/ai/verification";
import { Store } from "../bun/backend/store";
import { Tools, loadManifest } from "../bun/backend/tools";
import { Pipeline } from "../bun/backend/pipeline";
import { LoadMonitor, canAdmit } from "../bun/backend/load";
import { optionsSchema } from "../shared/model";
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
let nextHousekeep = Date.now() + 120000;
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
	const pipeline = new Pipeline(
		store,
		tools,
		new AIClient(store, verificationFetch(root) ?? fetch),
	);
	const task = (async () => {
		await Promise.resolve();
		try {
			if (job.kind === "live") {
				await runLive(store, tools, job, controller.signal);
			} else if (job.kind === "cleanup") {
				await new JobSources(store, tools).housekeep(controller.signal);
				controller.signal.throwIfAborted();
				store.patchJob(job.id, { state: "succeeded", stage: "Ready", progress: 100 });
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
	if (process.env.CUTSY_TIDY === "1" && Date.now() >= nextHousekeep) {
		if (
			!store
				.jobs()
				.some(
					(job) => job.kind === "cleanup" && ["queued", "running"].includes(job.state),
				)
		)
			store.createJob("", "cleanup", optionsSchema.parse({}), "Source housekeeping");
		nextHousekeep = Date.now() + 6 * 3600000;
	}
	for (const [id, item] of active)
		if (store.job(id)?.state === "cancelled")
			item.controller.abort(new DOMException("Cancelled", "AbortError"));
	if (
		!store.get("paused", false) &&
		![...active.values()].some((item) => item.kind === "cleanup")
	) {
		const quick = [...active.values()].filter((item) => item.kind === "render").length;
		if (!quick) {
			const job = store.claim("quick");
			if (job) launch(job);
		}
		const heavy = [...active.values()].filter((item) => item.kind !== "render").length;
		if (canAdmit(heavy, lastStart, load.busy(), Date.now(), maxWorkers)) {
			const waiting = store
				.jobs()
				.filter((job) => job.state === "queued" && job.kind !== "render")
				.sort((a, b) => a.createdAt - b.createdAt)[0];
			if (waiting && (waiting.kind !== "cleanup" || active.size === 0)) {
				const job = store.claim("heavy");
				if (job) {
					lastStart = Date.now();
					launch(job);
				}
			}
		}
	}
	await Bun.sleep(200);
}
await Promise.allSettled([...active.values()].map((item) => item.task));
await watchTask;
store.close();
