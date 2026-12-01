import type { Store } from "./store";
import type { Box } from "../../shared/templates";
const pending = new Map<string, Promise<Box | null>>();
const box = (value: unknown): Box | null => {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const item = value as Record<string, unknown>;
	return [item.x, item.y, item.w, item.h].every(
		(number) => typeof number === "number" && Number.isFinite(number),
	) &&
		Number(item.w) > 0 &&
		Number(item.h) > 0
		? (value as Box)
		: null;
};
export class SourceCamera {
	constructor(
		readonly store: Store,
		readonly find: (paths: string[], signal: AbortSignal) => Promise<Box | null>,
	) {}
	async get(jobId: string, source: string, signal: AbortSignal): Promise<Box | null> {
		const job = this.store.job(jobId);
		if (!job) return this.find([source], signal);
		const creator = job.options.creatorId
			? this.store.entity(job.options.creatorId)
			: undefined;
		if (creator?.data.cam_none === true) return null;
		const known = box(creator?.data.cam);
		if (known) return known;
		if ("camSrc" in job.checkpoint) return box(job.checkpoint.camSrc);
		const key = `${this.store.root}:${job.id}`;
		let task = pending.get(key);
		if (!task) {
			task = (async () => {
				let found: Box | null;
				try {
					found = await this.find([source], signal);
					signal.throwIfAborted();
				} catch (error) {
					signal.throwIfAborted();
					found = null;
				}
				const current = this.store.job(job.id);
				if (current)
					this.store.patchJob(job.id, {
						checkpoint: { ...current.checkpoint, camSrc: found },
					});
				if (creator && found) {
					const latest = this.store.entity(creator.id);
					if (latest)
						this.store.saveEntity({
							...latest,
							data: { ...latest.data, cam: found, cam_auto: true },
						});
				}
				return found;
			})();
			pending.set(key, task);
			void task.finally(() => pending.delete(key)).catch(() => {});
		}
		const found = await task;
		signal.throwIfAborted();
		return found;
	}
}
