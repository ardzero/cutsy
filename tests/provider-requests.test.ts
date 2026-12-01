import { expect, test } from "bun:test";
import { ProviderRequests } from "../src/bun/backend/provider-requests";
test("request budgets use rolling windows and release lookup slots on failure", async () => {
	let now = 0;
	const gate = new ProviderRequests(() => now);
	gate.check("x", 2, 100);
	gate.check("x", 2, 100);
	expect(() => gate.check("x", 2, 100)).toThrow();
	now = 100;
	gate.check("x", 2, 100);
	let release: () => void = () => {};
	const blocked = new Promise<void>((resolve) => {
		release = resolve;
	});
	const tasks = Array.from({ length: 16 }, () => gate.lookup(() => blocked));
	await expect(gate.lookup(async () => {})).rejects.toThrow("Lots");
	release();
	await Promise.all(tasks);
	await expect(
		gate.lookup(async () => {
			throw Error("failed");
		}),
	).rejects.toThrow("failed");
	await gate.lookup(async () => {});
});
