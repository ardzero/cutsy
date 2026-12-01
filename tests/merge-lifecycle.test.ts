import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { optionsSchema } from "../src/shared/model";
import { cleanupStorage } from "../src/bun/backend/storage";

test("both worker lanes advance epochs and alert transitions; leases keep cancelled work busy", () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-merge-"));
	const store = new Store(root);
	try {
		const options = optionsSchema.parse({});
		const heavy = store.createJob("fixture", "file", options, "Heavy");
		const quick = store.createJob("fixture", "render", options, "Quick");
		const epoch = store.queueEpoch();
		expect(store.claim("heavy")?.id).toBe(heavy.id);
		expect(store.claim("quick")?.id).toBe(quick.id);
		expect(store.queueEpoch()).toBe(epoch + 2);
		expect(store.hasActiveWork(false)).toBe(true);
		store.acquireClip("fixture", "test", Date.now() + 60_000);
		store.patchJob(heavy.id, { state: "cancelled" });
		store.patchJob(quick.id, { state: "succeeded" });
		expect(store.hasActiveWork(false)).toBe(true);
		expect(cleanupStorage(store, Number.MAX_SAFE_INTEGER)).toEqual({
			removed: 0,
			bytes: 0,
		});
		store.releaseClip("fixture", "test");
		expect(store.hasActiveWork()).toBe(false);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
