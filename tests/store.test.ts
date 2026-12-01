import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { optionsSchema, wordSchema, pickSchema } from "../src/shared/model";
test("claim is exclusive and restart recovers an incomplete job", () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-store-"));
	const a = new Store(root),
		b = new Store(root);
	try {
		const j = a.createJob("fixture", "file", optionsSchema.parse({}), "Fixture");
		expect(b.claim()?.id).toBe(j.id);
		expect(a.claim()).toBeUndefined();
		a.recover();
		expect(a.claim()?.id).toBe(j.id);
		a.patchJob(j.id, { state: "cancelled" });
		expect(b.claim()).toBeUndefined();
	} finally {
		a.close();
		b.close();
		rmSync(root, { recursive: true, force: true });
	}
});
test("reject invalid timing and unbounded options", () => {
	expect(wordSchema.safeParse({ w: "word", s: 3, e: 1 }).success).toBe(false);
	expect(optionsSchema.safeParse({ minLength: 60, maxLength: 10 }).success).toBe(false);
	expect(
		pickSchema.safeParse({ start: 4, end: 1, score: 400, hook: "bad", title: "bad" })
			.success,
	).toBe(false);
});

test("restart acknowledges a persisted cancellation without requeueing it", () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-cancel-"));
	const store = new Store(root);
	try {
		const job = store.createJob("fixture", "file", optionsSchema.parse({}), "Fixture");
		store.claim();
		store.patchJob(job.id, { state: "cancelled", stage: "Stopping" });
		store.recover();
		expect(store.job(job.id)?.stage).toBe("Cancelled");
		expect(store.claim()).toBeUndefined();
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
