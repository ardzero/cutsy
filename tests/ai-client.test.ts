import { test, expect } from "bun:test";
import { z } from "zod";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../src/bun/backend/store";
import { AIClient, type Provider } from "../src/bun/backend/ai";
class FixtureClient extends AIClient {
	override async key() {
		return "fixture-secret";
	}
}
const schema = z.array(z.string());
const answer = (provider: Provider, value: string) =>
	provider === "gemini"
		? {
				candidates: [{ content: { parts: [{ text: value }] } }],
				usageMetadata: { promptTokenCount: 8, totalTokenCount: 12 },
			}
		: provider === "anthropic"
			? {
					content: [{ type: "text", text: value }],
					usage: { input_tokens: 8, output_tokens: 4 },
				}
			: {
					choices: [{ message: { content: value } }],
					usage: { prompt_tokens: 8, completion_tokens: 4 },
				};
function fixture(
	provider: Provider,
	handler: (body: Record<string, unknown>, index: number) => Response,
) {
	const root = mkdtempSync(join(tmpdir(), "cutsy-ai-"));
	const store = new Store(root);
	store.set("ai", {
		provider,
		models: ["first", "second"],
		baseUrl: "https://fixture.invalid",
	});
	let calls = 0;
	const client = new FixtureClient(store, (async (_input, init) => {
		init?.signal?.throwIfAborted();
		return handler(JSON.parse(String(init?.body)), calls++);
	}) as typeof fetch);
	return {
		client,
		store,
		close() {
			store.close();
			rmSync(root, { recursive: true, force: true });
		},
	};
}
for (const provider of ["gemini", "anthropic", "custom"] as Provider[]) {
	test(`${provider} generation validates output and records actual usage`, async () => {
		const f = fixture(provider, () => Response.json(answer(provider, '["ok"]')));
		try {
			expect(
				await f.client.generate("test", schema, "Fixture", { jobId: "job" }),
			).toEqual(["ok"]);
			expect(f.store.usages()[0]).toMatchObject({
				input: 8,
				output: 4,
				purpose: "Fixture",
				provider,
			});
		} finally {
			f.close();
		}
	});
}
test("invalid schema retries the same model; both usages count", async () => {
	const models: unknown[] = [];
	const f = fixture("custom", (body, i) => {
		models.push(body.model);
		return Response.json(answer("custom", i === 0 ? "[123]" : '["valid"]'));
	});
	try {
		expect(await f.client.generate("test", schema, "Fallback")).toEqual(["valid"]);
		expect(models).toEqual(["first", "first"]);
		expect(f.store.usages()).toHaveLength(2);
	} finally {
		f.close();
	}
});
test("OpenAI compatibility removes refused extras", async () => {
	const bodies: Record<string, unknown>[] = [];
	const f = fixture("custom", (body, i) => {
		bodies.push(body);
		return i < 2
			? new Response("not supported", { status: 400 })
			: Response.json(answer("custom", '["ok"]'));
	});
	try {
		await f.client.generate("test", schema, "Compat");
		expect(bodies[0]).toHaveProperty("temperature");
		expect(bodies[1]).not.toHaveProperty("temperature");
		expect(bodies[2]).not.toHaveProperty("response_format");
	} finally {
		f.close();
	}
});
test("Gemini schema refusal uses plain wrapped JSON", async () => {
	const bodies: Record<string, unknown>[] = [];
	const f = fixture("gemini", (body, i) => {
		bodies.push(body);
		return i === 0
			? new Response("schema unsupported", { status: 422 })
			: Response.json(answer("gemini", '{"items":["ok"]}'));
	});
	try {
		await f.client.generate("test", schema, "Compat");
		expect(bodies[0]).toHaveProperty("generationConfig");
		expect(bodies[1]).not.toHaveProperty("generationConfig");
	} finally {
		f.close();
	}
});
test("aborted generation never records a call", async () => {
	const f = fixture("custom", () => {
		throw new Error("should not fetch");
	});
	try {
		const c = new AbortController();
		c.abort();
		await expect(
			f.client.generate("test", schema, "Abort", { signal: c.signal }),
		).rejects.toThrow();
		expect(f.store.usages()).toHaveLength(0);
	} finally {
		f.close();
	}
});

for (const provider of ["gemini", "anthropic", "custom"] as Provider[]) {
	test(`${provider} honors the caption task temperature`, async () => {
		const f = fixture(provider, (body) => {
			const temperature =
				provider === "gemini"
					? (body.generationConfig as Record<string, unknown>).temperature
					: body.temperature;
			expect(temperature).toBe(0);
			return Response.json(answer(provider, '["ok"]'));
		});
		try {
			expect(
				await f.client.generate("test", schema, "Caption fix", { temperature: 0 }),
			).toEqual(["ok"]);
		} finally {
			f.close();
		}
	});
}

test("audio requests cannot silently fall through to a text-only protocol", async () => {
	const f = fixture("custom", () => {
		throw new Error("Audio must not be sent");
	});
	try {
		expect(await f.client.canHear()).toBe(false);
		await expect(
			f.client.generate("test", schema, "Audio", {
				audio: { data: "fixture", mime: "audio/wav" },
			}),
		).rejects.toThrow("can't listen");
	} finally {
		f.close();
	}
});

test("Gemini receives inline audio through its native protocol", async () => {
	const f = fixture("gemini", (body) => {
		const contents = body.contents as { parts: unknown[] }[];
		expect(contents[0]?.parts[0]).toEqual({
			inlineData: { mimeType: "audio/wav", data: "synthetic-audio" },
		});
		expect((body.generationConfig as Record<string, unknown>).temperature).toBe(0.15);
		return Response.json(answer("gemini", '["heard"]'));
	});
	try {
		expect(await f.client.canHear()).toBe(true);
		expect(
			await f.client.generate("fixture", schema, "Listening", {
				audio: { data: "synthetic-audio", mime: "audio/wav" },
				temperature: 0.15,
			}),
		).toEqual(["heard"]);
	} finally {
		f.close();
	}
});

test("Gemini keeps local length validation after relaxing the serving schema", async () => {
	const f = fixture("gemini", (body) => {
		const configuration = body.generationConfig as {
			responseJsonSchema: { items: Record<string, unknown> };
		};
		expect(configuration.responseJsonSchema.items.maxLength).toBeUndefined();
		return Response.json(answer("gemini", '["too long"]'));
	});
	try {
		await expect(
			f.client.generate(
				"test",
				z.array(z.string().max(2)).max(20000),
				"Validation fixture",
			),
		).rejects.toThrow();
	} finally {
		f.close();
	}
});

test("busy generation immediately tries the next model", async () => {
	const models: unknown[] = [];
	const f = fixture("custom", (body, index) => {
		models.push(body.model);
		return index === 0
			? new Response("busy", { status: 503 })
			: Response.json(answer("custom", '["ok"]'));
	});
	try {
		expect(await f.client.generate("test", schema, "Busy")).toEqual(["ok"]);
		expect(models).toEqual(["first", "second"]);
	} finally {
		f.close();
	}
});
