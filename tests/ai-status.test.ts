import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { AIClient } from "../src/bun/backend/ai";
import { configSchema, normalizeProvider } from "../src/bun/backend/ai/providers";
import { explainAI } from "../src/bun/backend/ai/problems";
import { Store } from "../src/bun/backend/store";
import fixtures from "./fixtures/maintenance/ai-problems.json";
const fixture = (
	fetcher: typeof fetch,
	now = Date.now,
	pause = async (_ms: number) => {},
) => {
	const dir = mkdtempSync(join(tmpdir(), "cutsy-ai-status-")),
		store = new Store(dir);
	store.set("ai", {
		provider: "openai",
		models: ["mock-model", "never-fallback"],
		baseUrl: "https://fixture.invalid",
	});
	const ai = new AIClient(store, fetcher, pause, now);
	ai.key = async () => "fixture-key";
	return {
		store,
		ai,
		close: () => {
			store.close();
			rmSync(dir, { recursive: true, force: true });
		},
	};
};
test("AI error explanations match deterministic reference fixtures", () => {
	const config = { provider: "gemini" as const, models: ["mock-model"], baseUrl: "" };
	for (const f of fixtures.problems)
		expect(explainAI(new Error(f.error), config)).toBe(f.expected);
});
test("AI aliases normalize before runtime validation and never introduce a plaintext key", () => {
	for (const [alias, expected] of Object.entries({
		google: "gemini",
		grok: "xai",
		claude: "anthropic",
		local: "ollama",
	})) {
		const parsed = configSchema.parse({
			provider: " " + alias.toUpperCase() + " ",
			models: ["mock-model"],
			key: "discarded",
		});
		expect(parsed.provider).toBe(expected);
		expect(parsed).not.toHaveProperty("key");
	}
	expect(normalizeProvider("OpenAI")).toBe("openai");
});
test("connection-test success matches reference reply and counts usage once", async () => {
	const f = fixture((async () =>
		Response.json({
			choices: [{ message: { content: '["ok"]' } }],
			usage: { prompt_tokens: 3, completion_tokens: 4 },
		})) as typeof fetch);
	try {
		expect(await f.ai.test()).toEqual(fixtures.success);
		expect(f.store.usages().length).toBe(1);
		expect(f.ai.problem()).toBe("");
	} finally {
		f.close();
	}
});
test("two busy replies succeed with busy state and one two-second injected pause", async () => {
	let calls = 0;
	const delays: number[] = [];
	const f = fixture(
		(async () => {
			calls++;
			return new Response("busy", { status: 503 });
		}) as typeof fetch,
		Date.now,
		async (ms) => {
			delays.push(ms);
		},
	);
	try {
		f.ai.noteProblem(Error("HTTP 401 refused"));
		expect(f.ai.problem()).toContain("refused");
		expect(await f.ai.test()).toEqual(fixtures.busy);
		expect(calls).toBe(2);
		expect(delays).toEqual([2000]);
		expect(f.ai.problem()).toBe("");
	} finally {
		f.close();
	}
});
test("busy then success clears warning without model fallback", async () => {
	let calls = 0;
	const f = fixture((async () =>
		++calls === 1
			? new Response("busy", { status: 500 })
			: Response.json({
					choices: [{ message: { content: '["ok"]' } }],
					usage: { prompt_tokens: 3, completion_tokens: 4 },
				})) as typeof fetch);
	try {
		expect(await f.ai.test()).toEqual(fixtures.success);
		expect(calls).toBe(2);
	} finally {
		f.close();
	}
});
test("AI problems persist across clients expire after six hours and contain no provider secret", async () => {
	let now = 1000;
	const f = fixture(
		(async () =>
			new Response("fixture-key unauthorized", { status: 401 })) as typeof fetch,
		() => now,
	);
	try {
		await expect(f.ai.test()).rejects.toThrow("401");
		expect(f.ai.problem()).toContain("refused the key");
		expect(f.ai.problem()).not.toContain("fixture-key");
		const next = new AIClient(
			f.store,
			f.ai.fetcher,
			async () => {},
			() => now,
		);
		expect(next.problem()).toBe(f.ai.problem());
		now += 6 * 3600000;
		expect(next.problem()).toBe("");
		f.ai.noteProblem(Error("HTTP 429 exhausted"));
		f.ai.clearProblem();
		expect(next.problem()).toBe("");
	} finally {
		f.close();
	}
});
test("normal generation records actionable failure and clears it on a valid answer", async () => {
	let fail = true;
	const f = fixture((async () =>
		fail
			? new Response("unauthorized", { status: 401 })
			: Response.json({
					choices: [{ message: { content: '["ok"]' } }],
					usage: { prompt_tokens: 1, completion_tokens: 1 },
				})) as typeof fetch);
	try {
		await expect(f.ai.generate("prompt", z.array(z.string()), "fixture")).rejects.toThrow(
			"401",
		);
		expect(f.ai.problem()).toContain("refused");
		fail = false;
		expect(await f.ai.generate("prompt", z.array(z.string()), "fixture")).toEqual(["ok"]);
		expect(f.ai.problem()).toBe("");
	} finally {
		f.close();
	}
});

test("pre-start check rejects missing setup and probes only a recent problem", async () => {
	const f = fixture((async () => {
		throw new Error("no network");
	}) as typeof fetch);
	try {
		let probes = 0;
		f.ai.test = async () => {
			probes++;
			return { ok: true } as never;
		};
		await f.ai.requireReady();
		expect(probes).toBe(0);
		f.ai.noteProblem(new Error("HTTP 503 busy"));
		await f.ai.requireReady();
		expect(probes).toBe(1);
		f.ai.ready = async () => false;
		await expect(f.ai.requireReady()).rejects.toThrow("Add an AI key");
		expect(probes).toBe(1);
	} finally {
		f.close();
	}
});

test("provider refusal queues one local and remote alert per half hour", async () => {
	const f = fixture(
		(async () => new Response("refused", { status: 401 })) as typeof fetch,
	);
	try {
		for (let i = 0; i < 2; i++)
			await expect(
				f.ai.generate("test", z.array(z.string()), "Fixture"),
			).rejects.toThrow();
		expect(
			f.store.db
				.query<{ n: number }, []>(
					"SELECT count(*) AS n FROM notices WHERE kind='ai-provider'",
				)
				.get()!.n,
		).toBe(1);
		expect(
			f.store.db
				.query<{ n: number }, []>(
					"SELECT count(*) AS n FROM alert_outbox WHERE state='pending'",
				)
				.get()!.n,
		).toBe(1);
	} finally {
		f.close();
	}
});

test("finding models for an unsaved endpoint leaves the active connection intact", async () => {
	const { ai, close } = fixture((async (url, init) => {
		expect(String(url)).toBe("http://localhost:11434/v1/models");
		expect(new Headers(init?.headers).has("authorization")).toBe(false);
		return Response.json({ data: [{ id: "llama3" }] });
	}) as typeof fetch);
	try {
		const before = ai.config();
		expect(
			await ai.models(undefined, {
				provider: "ollama",
				baseUrl: "http://localhost:11434/v1",
			}),
		).toEqual(["llama3"]);
		expect(ai.config()).toEqual(before);
	} finally {
		close();
	}
});
