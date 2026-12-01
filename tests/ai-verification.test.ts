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
