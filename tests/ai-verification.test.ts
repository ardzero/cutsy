import { test, expect } from "bun:test";
import { verificationFetch } from "../src/bun/backend/ai/verification";

test("live verification rejects other destinations and stops network calls after quota", async () => {
	const old = process.env.CUTSY_VERIFY_LIVE_AI;
	const original = globalThis.fetch;
	let calls = 0;
	try {
		process.env.CUTSY_VERIFY_LIVE_AI = "gemini";
		globalThis.fetch = (async () => {
			calls++;
			return new Response("", { status: 429 });
		}) as typeof fetch;
		const guarded = verificationFetch("/private/tmp/cutsy-ai-policy-test")!;
		await expect(guarded("https://example.com")).rejects.toThrow("only permits");
		expect(calls).toBe(0);
		await guarded("https://generativelanguage.googleapis.com/v1beta/models");
		await expect(
			guarded("https://generativelanguage.googleapis.com/v1beta/models"),
		).rejects.toThrow("budget stopped");
		expect(calls).toBe(1);
	} finally {
		globalThis.fetch = original;
		if (old === undefined) delete process.env.CUTSY_VERIFY_LIVE_AI;
		else process.env.CUTSY_VERIFY_LIVE_AI = old;
	}
});

test("verification reserves the call budget before concurrent requests", async () => {
	const live = process.env.CUTSY_VERIFY_LIVE_AI;
	const cap = process.env.CUTSY_VERIFY_AI_CALL_CAP;
	const original = globalThis.fetch;
	let calls = 0;
	try {
		process.env.CUTSY_VERIFY_LIVE_AI = "gemini";
		process.env.CUTSY_VERIFY_AI_CALL_CAP = "15";
		globalThis.fetch = (async () => {
			calls++;
			return new Response("{}", { status: 200 });
		}) as typeof fetch;
		const guarded = verificationFetch("/private/tmp/cutsy-ai-policy-test")!;
		await Promise.allSettled(
			Array.from({ length: 20 }, () =>
				guarded("https://generativelanguage.googleapis.com/v1beta/models"),
			),
		);
		expect(calls).toBe(15);
	} finally {
		globalThis.fetch = original;
		if (live === undefined) delete process.env.CUTSY_VERIFY_LIVE_AI;
		else process.env.CUTSY_VERIFY_LIVE_AI = live;
		if (cap === undefined) delete process.env.CUTSY_VERIFY_AI_CALL_CAP;
		else process.env.CUTSY_VERIFY_AI_CALL_CAP = cap;
	}
});

test("verification stops on a billing refusal even when its status is 400", async () => {
	const old = process.env.CUTSY_VERIFY_LIVE_AI;
	const original = globalThis.fetch;
	let calls = 0;
	try {
		process.env.CUTSY_VERIFY_LIVE_AI = "gemini";
		globalThis.fetch = (async () => {
			calls++;
			return new Response("billing disabled", { status: 400 });
		}) as typeof fetch;
		const guarded = verificationFetch("/private/tmp/cutsy-ai-policy-test")!;
		await guarded("https://generativelanguage.googleapis.com/v1beta/models");
		await expect(
			guarded("https://generativelanguage.googleapis.com/v1beta/models"),
		).rejects.toThrow("budget stopped");
		expect(calls).toBe(1);
	} finally {
		globalThis.fetch = original;
		if (old === undefined) delete process.env.CUTSY_VERIFY_LIVE_AI;
		else process.env.CUTSY_VERIFY_LIVE_AI = old;
	}
});
