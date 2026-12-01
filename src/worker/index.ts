import { JobSources } from "../bun/backend/job-sources";
import { AIClient } from "../bun/backend/ai";
import { verificationFetch } from "../bun/backend/ai/verification";
import { Store } from "../bun/backend/store";
import { Tools, loadManifest } from "../bun/backend/tools";
import { Pipeline } from "../bun/backend/pipeline";

const root = process.env.CUTSY_DATA;
const manifest = process.env.CUTSY_MANIFEST;
if (!root || !manifest)
	throw new Error("Worker requires explicit workspace and pinned manifest");
const store = new Store(root);
const artifacts = await loadManifest(manifest);
const tools = new Tools(store, artifacts);
const pipeline = new Pipeline(
	store,
	tools,
	new AIClient(store, verificationFetch(root) ?? fetch),
);
let quitting = false;
let active: AbortController | undefined;
const stop = () => {
	quitting = true;
	active?.abort(new DOMException("App is quitting", "AbortError"));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
while (!quitting) {
	if (store.get("paused", false)) {
		await Bun.sleep(500);
		continue;
	}
	const job = store.claim();
	if (!job) {
		await Bun.sleep(500);
		continue;
	}
	active = new AbortController();
	const cancellation = setInterval(() => {
		if (store.job(job.id)?.state === "cancelled")
			active?.abort(new DOMException("Cancelled", "AbortError"));
	}, 200);
	try {
		if (job.kind === "live")
			throw new Error("Live recording worker is not connected yet");
		if (job.kind === "cleanup") {
			await new JobSources(store, tools).housekeep(active.signal);
			store.patchJob(job.id, { state: "succeeded", stage: "Ready", progress: 100 });
		} else await pipeline.execute(job, active.signal);
	} catch (error) {
		const cancelled = active.signal.aborted || store.job(job.id)?.state === "cancelled";
		store.patchJob(job.id, {
			state: quitting ? "queued" : cancelled ? "cancelled" : "failed",
			stage: quitting
				? "Paused for restart"
				: cancelled
					? "Cancelled"
					: "Needs attention",
			error: cancelled ? null : error instanceof Error ? error.message : String(error),
		});
	} finally {
		clearInterval(cancellation);
		active = undefined;
	}
}
store.close();
