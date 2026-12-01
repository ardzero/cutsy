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
		const guarded = verificationFetch("/private/tmp/cutsy-ai-policy-test-1")!;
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
		const guarded = verificationFetch("/private/tmp/cutsy-ai-policy-test-2")!;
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
		const guarded = verificationFetch("/private/tmp/cutsy-ai-policy-test-3")!;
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

test("verification shares its network budget and blocks camera requests", async () => {
	const old = process.env.CUTSY_VERIFY_LIVE_AI;
	try {
		process.env.CUTSY_VERIFY_LIVE_AI = "gemini";
		const root = "/private/tmp/cutsy-ai-policy-shared";
		expect(verificationFetch(root)).toBe(verificationFetch(root));
		const { AIClient } = await import("../src/bun/backend/ai");
		const { z } = await import("zod");
		const client = new AIClient({ root } as never);
		await expect(
			client.generate("blocked", z.unknown(), "Fixture", {
				images: [{ data: "fixture", mime: "image/jpeg" }],
			}),
		).rejects.toThrow("transcript and audio only");
		const { findAI } = await import("../src/bun/backend/camera-ai");
		const ai = {
			generate: async () => {
				throw new Error("must not call");
			},
		} as never;
		expect(
			await findAI({} as never, ["no-file-access"], new AbortController().signal, ai),
		).toEqual({ looked: false, box: null });
	} finally {
		if (old === undefined) delete process.env.CUTSY_VERIFY_LIVE_AI;
		else process.env.CUTSY_VERIFY_LIVE_AI = old;
	}
});

test("transport rejects image parts for default and injected clients before network", async () => {
	const old = process.env.CUTSY_VERIFY_LIVE_AI;
	const original = globalThis.fetch;
	let calls = 0;
	try {
		process.env.CUTSY_VERIFY_LIVE_AI = "gemini";
		const network = (async () => {
			calls++;
			return new Response("{}");
		}) as typeof fetch;
		globalThis.fetch = network;
		const { AIClient } = await import("../src/bun/backend/ai");
		for (const injected of [false, true]) {
			const store = { root: `/private/tmp/cutsy-image-transport-${injected}` } as never;
			const client = injected ? new AIClient(store, network) : new AIClient(store);
			for (const part of [
				{ inlineData: { mimeType: "image/jpeg", data: "fixture" } },
				{ fileData: { mimeType: "image/png", fileUri: "fixture" } },
				{ type: "input_image", image_url: "fixture" },
			]) {
				await expect(
					client.fetcher(
						"https://generativelanguage.googleapis.com/v1beta/models/test:generateContent",
						{
							method: "POST",
							body: JSON.stringify({ contents: [{ parts: [part] }] }),
						},
					),
				).rejects.toThrow("transcript and audio only");
			}
		}
		expect(calls).toBe(0);
	} finally {
		globalThis.fetch = original;
		if (old === undefined) delete process.env.CUTSY_VERIFY_LIVE_AI;
		else process.env.CUTSY_VERIFY_LIVE_AI = old;
	}
});
