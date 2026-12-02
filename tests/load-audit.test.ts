import { expect, test } from "bun:test";
import { LoadMonitor } from "../src/bun/backend/load";

test("missing workspace preserves the last disk reading without crashing admission", () => {
	const monitor = new LoadMonitor("/private/tmp/cutsy-missing-" + crypto.randomUUID());
	monitor.state.diskFree = 2;
	expect(() => monitor.sample(20000)).not.toThrow();
	expect(monitor.state.diskFree).toBe(2);
	expect(monitor.diskFull()).toBe(true);
});
