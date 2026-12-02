import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { Store } from "../src/bun/backend/store";
import { Jobs } from "../src/bun/backend/jobs";
import { Templates } from "../src/bun/backend/templates";
import { optionsSchema } from "../src/shared/model";
test("restarting midway retains job options and a deleted source remains queue-visible", () => {
	const root = mkdtempSync("/private/tmp/cutsy-jobs-audit-");
	let store = new Store(root);
	try {
		const job = store.createJob(
			"/missing/video.mp4",
			"file",
			optionsSchema.parse({}),
			"Missing source",
		);
		store.patchJob(job.id, {
			state: "running",
			checkpoint: { duration: 180, marker: "kept" },
		});
		store.close();
		store = new Store(root);
		const jobs = new Jobs(store, new Templates(store));
		expect(store.job(job.id)?.checkpoint.marker).toBe("kept");
		expect(store.job(job.id)?.options).toEqual(job.options);
		expect(jobs.handle({ type: "queue" }).queue?.busy).toBe(1);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
