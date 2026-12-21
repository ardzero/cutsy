import { z } from "zod";
import { AlertOutbox } from "./alerts";
import { Notices, UsageLedger } from "./maintenance";
import { ModelProbes, modelPolicy } from "./ai/discovery";
import {
	AIError,
	abortableDelay,
	arr,
	audioModelsFor,
	busyAI,
	callWire,
	configSchema,
	eventsJSON,
	explainAI,
	obj,
	parseJSON,
	providers,
	redact,
	retryDelay,
	type AIConfig,
	type GenerateOptions,
} from "./ai/helpers";
import type { Store } from "./store";

export {
	AIError,
	arr,
	eventsJSON,
	obj,
	parseJSON,
	providers,
	redact,
	retryDelay,
	type AIConfig,
	type Provider,
} from "./ai/helpers";

export class AIClient {
	private readonly probes = new ModelProbes((...args) => this.fetcher(...args));
	private readonly ledger: UsageLedger;
	private readonly keyCache = new Map<string, string>();

	constructor(
		readonly store: Store,
		readonly fetcher: typeof fetch = fetch,
		readonly pause: (milliseconds: number) => Promise<void> = abortableDelay,
		readonly now = Date.now,
	) {
		this.ledger = new UsageLedger(store);
	}

	config(): AIConfig {
		return configSchema.parse(
			this.store.get("ai", {
				provider: "gemini",
				models: ["gemini-2.5-flash"],
				baseUrl: "",
			}),
		);
	}

	async key(provider = this.config().provider) {
		if (provider === "ollama" || provider === "lmstudio") return "";
		const cached = this.keyCache.get(provider);
		if (cached !== undefined) return cached;
		const secret =
			(await Bun.secrets.get({ service: "com.ardzero.cutsy.ai", name: provider })) ?? "";
		this.keyCache.set(provider, secret);
		return secret;
	}

	async ready() {
		const c = this.config();
		return Boolean(
			c.models.length &&
			c.provider &&
			(["ollama", "lmstudio", "custom"].includes(c.provider) || (await this.key())) &&
			(c.provider !== "custom" || c.baseUrl),
		);
	}

	noteProblem(error: unknown) {
		const text = explainAI(error, this.config());
		if (text) this.store.set("internal.aiProblem", { text, at: this.now() });
	}

	clearProblem() {
		this.store.set("internal.aiProblem", { text: "", at: 0 });
	}

	problem() {
		const problem = this.store.get("internal.aiProblem", { text: "", at: 0 });
		return problem.text && this.now() - problem.at < 6 * 3600000 ? problem.text : "";
	}

	async requireReady() {
		if (!(await this.ready()))
			throw new Error("Add an AI key and model in Settings before finding clips.");
		if (!this.problem()) return;
		try {
			await this.test();
		} catch (error) {
			throw new Error(
				`The AI isn't working, so nothing was started. ${explainAI(error, this.config()) || this.problem()}`,
			);
		}
	}

	private providerTrouble(error: unknown) {
		const text = error instanceof Error ? error.message : String(error ?? "");
		const refused =
			/^HTTP (401|403)\b/.test(text) ||
			/billing|spending? cap/i.test(text) ||
			(/^HTTP 429\b/.test(text) &&
				((error instanceof AIError && error.daily) || /per ?day|daily/i.test(text)));
		if (!refused) return;
		try {
			this.store.db
				.transaction(() => {
					const last = this.store.get<number>("internal.aiAlertAt", 0);
					if (last && this.now() - last < 1800000) return;
					const title = "The AI stopped working: no clips can be picked";
					const detail = explainAI(error, this.config()).slice(0, 300);
					new Notices(this.store).add("ai-provider", title, detail);
					new AlertOutbox(this.store).enqueue(title, detail, `ai-provider:${this.now()}`);
					this.store.set("internal.aiAlertAt", this.now());
				})
				.immediate();
		} catch {}
	}

	async canHear() {
		return this.config().provider === "gemini" && Boolean(await this.key());
	}

	async audioModels() {
		return (await this.canHear()) ? audioModelsFor(this.config()) : [];
	}

	async status() {
		const c = this.config();
		return {
			ready: await this.ready(),
			provider: providers[c.provider].label,
			model: c.models[0] ?? "",
			problem: this.problem(),
		};
	}

	async public() {
		const c = this.config();
		return { ...c, hasKey: Boolean(await this.key()) };
	}

	private validate(input: unknown) {
		const c = configSchema.parse(input);
		if (c.baseUrl) {
			const u = new URL(c.baseUrl);
			if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
				throw new Error("Use an HTTP or HTTPS endpoint without embedded credentials");
		}
		if (c.provider === "custom" && !c.baseUrl)
			throw new Error("Custom provider requires an endpoint");
		return c;
	}

	async save(c: AIConfig, key?: string) {
		c = this.validate(c);
		if (key !== undefined) {
			if (key)
				await Bun.secrets.set({
					service: "com.ardzero.cutsy.ai",
					name: c.provider,
					value: key,
				});
			else
				await Bun.secrets.delete({ service: "com.ardzero.cutsy.ai", name: c.provider });
			this.keyCache.set(c.provider, key);
		}
		this.store.set("ai", c);
		this.clearProblem();
	}

	async request(
		path: string,
		body: unknown,
		signal?: AbortSignal,
		method = "POST",
		endpoint: "models" | "interactions" = "models",
		connection?: { config: AIConfig; key: string },
	) {
		const c = connection?.config ?? this.config();
		const p = providers[c.provider];
		const key = connection?.key ?? (await this.key(c.provider));
		const base = (c.baseUrl || p.url).replace(/\/$/, "");
		const url =
			endpoint === "interactions"
				? `${base.replace(/\/models$/, "")}/interactions${path}`
				: `${base}${path}`;
		const headers: Record<string, string> = { "Content-Type": "application/json" };
		if (key) {
			if (p.wire === "gemini") headers["x-goog-api-key"] = key;
			else if (p.wire === "anthropic") headers["x-api-key"] = key;
			else headers.Authorization = `Bearer ${key}`;
		}
		if (p.wire === "anthropic") headers["anthropic-version"] = "2023-06-01";
		const r = await this.fetcher(url, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.any([
				signal ?? new AbortController().signal,
				AbortSignal.timeout(180000),
			]),
		});
		const text = await r.text();
		if (!r.ok) {
			const delay = Number(r.headers.get("retry-after") ?? NaN);
			const m = text.match(/"retryDelay"\s*:\s*"([\d.]+)s"/);
			throw new AIError(
				redact(`HTTP ${r.status}: ${text.slice(0, 700)}`, key),
				r.status,
				Number.isFinite(delay) ? Math.max(0, delay) : m ? Number(m[1]) : undefined,
				/PerDay|per day|daily/i.test(text),
			);
		}
		try {
			const parsed: unknown = JSON.parse(text);
			return Array.isArray(parsed) ? { data: parsed } : obj(parsed);
		} catch {
			return eventsJSON(text);
		}
	}

	async models(
		signal?: AbortSignal,
		draft?: { provider: string; baseUrl: string; key?: string },
	): Promise<string[]> {
		const saved = this.config();
		const c = draft
			? this.validate({ ...saved, provider: draft.provider, baseUrl: draft.baseUrl })
			: saved;
		const key =
			draft?.key ??
			(c.provider === saved.provider && c.baseUrl === saved.baseUrl
				? await this.key(c.provider)
				: "");
		const wire = providers[c.provider].wire;
		const gem = wire === "gemini";
		const d = await this.request(
			gem ? "?pageSize=200" : wire === "anthropic" ? "/models?limit=200" : "/models",
			undefined,
			signal,
			"GET",
			"models",
			{ config: c, key },
		);
		const found = modelPolicy(
			arr(gem ? d.models : d.data)
				.map(obj)
				.filter(
					(m) => !gem || arr(m.supportedGenerationMethods).includes("generateContent"),
				)
				.map((m) => String((gem ? m.name : m.id) ?? "").replace(/^models\//, "")),
		);
		return gem && key
			? this.probes.usable(found, c.baseUrl || providers[c.provider].url, key, signal)
			: found;
	}

	private async invoke<T>(
		model: string,
		prompt: string,
		schema: z.ZodType<T>,
		purpose: string,
		options: GenerateOptions = {},
	) {
		const c = this.config();
		const jsonSchema = z.toJSONSchema(schema, { unrepresentable: "any" });
		const wrapped = `${prompt}\nAnswer JSON only, as {"items": value}, where value follows this JSON Schema:\n${JSON.stringify(jsonSchema)}`;
		const { text, input, output } = await callWire(
			providers[c.provider].wire,
			(path, body, signal, method) => this.request(path, body, signal, method),
			model,
			prompt,
			wrapped,
			jsonSchema,
			options,
		);
		this.ledger.record(input, output, c.provider, model, purpose, options.jobId ?? null);
		return { answer: schema.parse(parseJSON(text)), tokens: input + output };
	}

	async generate<T>(
		prompt: string,
		schema: z.ZodType<T>,
		purpose: string,
		options: GenerateOptions = {},
	): Promise<T> {
		const c = this.config();
		if (!["ollama", "lmstudio", "custom"].includes(c.provider) && !(await this.key()))
			throw new Error("Add an AI key in Settings before finding clips");
		if (options.audio && providers[c.provider].wire !== "gemini")
			throw new Error("The AI service in use can't listen to audio.");
		let last: unknown;
		const models = options.audio ? await this.audioModels() : c.models;
		for (const model of models)
			for (let attempt = 0; attempt < 3; attempt++) {
				options.signal?.throwIfAborted();
				try {
					const { answer } = await this.invoke(model, prompt, schema, purpose, options);
					this.clearProblem();
					return answer;
				} catch (e) {
					options.signal?.throwIfAborted();
					last = e;
					if (!(e instanceof AIError)) continue;
					if (e.status >= 500 && model !== models.at(-1)) break;
					const wait = retryDelay(e, attempt, options.live);
					if (wait === null) break;
					await abortableDelay(wait, options.signal);
				}
			}
		this.noteProblem(last);
		this.providerTrouble(last);
		throw new Error(last instanceof Error ? last.message : "No AI model answered");
	}

	async test() {
		if (!(await this.ready()))
			throw new Error("Save a service, a model and a key first.");
		const model = this.config().models[0]!;
		for (let attempt = 0; attempt < 2; attempt++) {
			try {
				const { answer, tokens } = await this.invoke(
					model,
					'Answer with a JSON array that holds the single string "ok".',
					z.array(z.string()),
					"Connection test",
				);
				this.clearProblem();
				return {
					ok: true as const,
					model,
					tokens,
					answer: JSON.stringify(answer).slice(0, 80),
				};
			} catch (error) {
				if (busyAI(error)) {
					if (attempt === 0) {
						await this.pause(2000);
						continue;
					}
					this.clearProblem();
					return { ok: true as const, busy: true as const, model, tokens: 0, answer: "" };
				}
				this.noteProblem(error);
				throw error;
			}
		}
		throw new Error("No AI model answered");
	}
}
