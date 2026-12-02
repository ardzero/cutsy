import { expect, test } from "bun:test";
import {
	recoverRecording,
	type RecoveryDependencies,
} from "../src/bun/backend/live/recovery";
import { NotLive } from "../src/bun/backend/live/resolve";

const fixture = () => {
	let now = 0;
	const calls: (string | number)[] = [];
	const dependencies: RecoveryDependencies = {
		wait: async (ms) => {
			now += ms;
			calls.push(ms);
		},
		allowed: () => true,
		resolve: async () => {
			calls.push("resolve");
		},
		resume: async () => {
			calls.push("resume");
			return true;
		},
		finish: async () => {
			calls.push("finish");
		},
		fresh: async () => {
			calls.push("fresh");
		},
	};
	return { dependencies, calls, now: () => now };
};
const signal = () => new AbortController().signal;

test("recovery retries six rounds on fake clock before finishing waiting clips", async () => {
	const f = fixture();
	f.dependencies.resolve = async () => {
		f.calls.push("resolve");
		throw Error("network unavailable");
	};
	expect(await recoverRecording(f.dependencies, signal())).toBe("finished");
	expect(f.calls.filter((c) => c === "resolve")).toHaveLength(6);
	expect(f.calls.filter((c) => c === "finish")).toHaveLength(1);
	expect(f.now()).toBe(185000);
});
test("recovery resumes after delayed network return", async () => {
	const f = fixture();
	let attempts = 0;
	f.dependencies.resolve = async () => {
		if (++attempts < 3) throw Error("network");
	};
	expect(await recoverRecording(f.dependencies, signal())).toBe("resumed");
	expect(f.now()).toBe(65000);
	expect(f.calls).not.toContain("finish");
});
test("unrebuildable recording finishes its clips before starting a fresh recording", async () => {
	const f = fixture();
	f.dependencies.resume = async () => false;
	expect(await recoverRecording(f.dependencies, signal())).toBe("fresh");
	expect(f.calls).toEqual([5000, "resolve", "finish", "fresh"]);
});
test("offline and competing recordings finish without creating an empty recording", async () => {
	for (const offline of [true, false]) {
		const f = fixture();
		f.dependencies.allowed = () => offline;
		f.dependencies.resolve = async () => {
			throw new NotLive("offline");
		};
		expect(await recoverRecording(f.dependencies, signal())).toBe("finished");
		expect(f.calls).toEqual([5000, "finish"]);
	}
});
test("fresh-start retry never drains the old clips twice", async () => {
	const f = fixture();
	f.dependencies.resume = async () => false;
	let attempts = 0;
	f.dependencies.fresh = async () => {
		if (++attempts < 2) throw Error("temporary");
	};
	expect(await recoverRecording(f.dependencies, signal())).toBe("fresh");
	expect(f.calls.filter((c) => c === "finish")).toHaveLength(1);
	expect(f.now()).toBe(35000);
});
