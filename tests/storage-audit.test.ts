import { expect, test } from "bun:test";
import { Storage } from "../src/bun/backend/storage";
test("unavailable workspace reports zero capacity and a useful recovery message", () => {
	const storage = new Storage(
		"/private/tmp/cutsy-missing-" + crypto.randomUUID(),
		"/missing/choice.json",
	);
	expect(storage.info()).toMatchObject({
		free_gb: 0,
		total_gb: 0,
		used_gb: 0,
		full: true,
	});
	expect(storage.fullMessage()).toContain("0.0 GB free");
});
