import { verificationFetch } from "./ai/verification";
import { busyAI, explainAI, pythonStringList } from "./ai/problems";
import { purposeModels, fixThinking } from "./ai/model-policy";
import { Notices } from "./notices";
import { AlertOutbox } from "./alert-runtime";
import { UsageLedger } from "./usage";
import { modelPolicy, ModelProbes } from "./ai/discovery";
import { z } from "zod";
import { providers, configSchema, type AIConfig } from "./ai/providers";
import { obj, arr, redact, parseJSON, eventsJSON } from "./ai/parsing";
import { AIError, retryDelay, abortableDelay } from "./ai/retry";
import { geminiCall } from "./ai/gemini";
import { anthropicCall } from "./ai/anthropic";
import type { GenerateOptions } from "./ai/wire";
import { openaiCall } from "./ai/openai";
export { providers, type Provider, type AIConfig } from "./ai/providers";
export { obj, arr, redact, parseJSON, eventsJSON } from "./ai/parsing";
export { AIError, retryDelay } from "./ai/retry";
import type { Store } from "./store";

export class AIClient {
	private probes = new ModelProbes((...args) => this.fetcher(...args));
	constructor(
		readonly store: Store,
		fetcher: typeof fetch = fetch,
		readonly pause: (milliseconds: number) => Promise<void> = abortableDelay,
		readonly now = Date.now,
	) {
		this.fetcher = verificationFetch(store.root) ?? fetcher;
	}
	readonly fetcher: typeof fetch;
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
		return (
			(await Bun.secrets.get({ service: "com.ardzero.cutsy.ai", name: provider })) ?? ""
		);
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

	async canHear(): Promise<boolean> {
		return this.config().provider === "gemini" && Boolean(await this.key());
	}

	audioModels() {
		return this.canHear().then((ready) =>
			ready ? purposeModels(this.config(), "audio") : [],
		);
	}
	fixModels() {
		return purposeModels(this.config(), "fix");
	}
	fixThinking() {
		return fixThinking(this.config());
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
		purpose = "availability",
		connection?: { config: AIConfig; key: string },
	) {
		const c = connection?.config ?? this.config(),
			p = providers[c.provider],
			key = connection?.key ?? (await this.key(c.provider));
		const base = (c.baseUrl || p.url).replace(/\/$/, "");
		const url =
			endpoint === "interactions"
				? base.replace(/\/models$/, "") + "/interactions" + path
				: base + path;
		const headers: Record<string, string> = { "Content-Type": "application/json" };
		if (process.env.CUTSY_VERIFY_LIVE_AI === "gemini")
			headers["x-cutsy-purpose"] = purpose;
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
		const gem = providers[c.provider].wire === "gemini";
		const d = await this.request(
			gem
				? "?pageSize=200"
				: providers[c.provider].wire === "anthropic"
					? "/models?limit=200"
					: "/models",
			undefined,
			signal,
			"GET",
			"models",
			"availability",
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

	async generate<T>(
		prompt: string,
		schema: z.ZodType<T>,
		purpose: string,
		options: GenerateOptions = {},
	): Promise<T> {
		if (process.env.CUTSY_VERIFY_LIVE_AI === "gemini" && options.images?.length)
			throw new Error("Live verification permits transcript and audio only");
		const c = this.config(),
			p = providers[c.provider];
		if (!(await this.key()) && !["ollama", "lmstudio", "custom"].includes(c.provider))
			throw new Error("Add an AI key in Settings before finding clips");
		if (options.audio && p.wire !== "gemini")
			throw new Error("The AI service in use can't listen to audio.");

		const jsonSchema = z.toJSONSchema(schema, { unrepresentable: "any" });
		const wrapped =
			prompt +
			'\nAnswer JSON only, as {"items": value}, where value follows this JSON Schema:\n' +
			JSON.stringify(jsonSchema);
		let last: unknown;
		const models = options.audio ? await this.audioModels() : c.models;
		for (const model of models)
			for (let attempt = 0; attempt < 3; attempt++) {
				options.signal?.throwIfAborted();
				let answered = false;
				try {
					const client =
						p.wire === "gemini"
							? geminiCall
							: p.wire === "anthropic"
								? anthropicCall
								: openaiCall;
					const { text, input, output } = await client(
						(path, body, signal, method) =>
							this.request(path, body, signal, method, "models", purpose),
						model,
						prompt,
						wrapped,
						jsonSchema,
						options,
					);
					new UsageLedger(this.store).record(
						input,
						output,
						c.provider,
						model,
						purpose,
						options.jobId ?? null,
					);
					answered = true;
					const parsed = schema.parse(parseJSON(text));
					this.clearProblem();
					return parsed;
				} catch (e) {
					options.signal?.throwIfAborted();
					last = e;
					if (answered) continue;
					if (e instanceof AIError && e.status >= 500 && model !== models.at(-1)) break;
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
		const c = this.config(),
			model = c.models[0]!,
			p = providers[c.provider];
		const prompt = 'Answer with a JSON array that holds the single string "ok".';
		const schema = z.array(z.string()),
			jsonSchema = z.toJSONSchema(schema);
		const wrapped =
			prompt +
			'\nAnswer JSON only, as {"items": value}, where value follows this JSON Schema:\n' +
			JSON.stringify(jsonSchema);
		const call =
			p.wire === "gemini"
				? geminiCall
				: p.wire === "anthropic"
					? anthropicCall
					: openaiCall;
		for (let attempt = 0; attempt < 2; attempt++) {
			try {
				const { text, input, output } = await call(
					(path, body, signal, method) =>
						this.request(path, body, signal, method, "models", "availability"),
					model,
					prompt,
					wrapped,
					jsonSchema,
					{},
				);
				new UsageLedger(this.store).record(
					input,
					output,
					c.provider,
					model,
					"Connection test",
					null,
				);
				const answer = schema.parse(parseJSON(text));
				this.clearProblem();
				return {
					ok: true as const,
					model,
					tokens: input + output,
					answer: pythonStringList(answer).slice(0, 80),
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
