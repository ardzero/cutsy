import { z } from "zod";
import { providers, type Provider } from "../../../shared/providers";

export { providers, type Provider } from "../../../shared/providers";

const providerAliases: Record<string, Provider> = {
	google: "gemini",
	grok: "xai",
	claude: "anthropic",
	local: "ollama",
};

export const normalizeProvider = (value: string) => {
	const id = value.trim().toLowerCase();
	return providerAliases[id] ?? id;
};

export const configSchema = z.object({
	provider: z.preprocess(
		(value) => (typeof value === "string" ? normalizeProvider(value) : value),
		z.enum(Object.keys(providers) as [Provider, ...Provider[]]),
	),
	models: z.array(z.string()).min(1).max(5),
	baseUrl: z.string().default(""),
});

export type AIConfig = z.infer<typeof configSchema>;

export interface GenerateOptions {
	signal?: AbortSignal;
	jobId?: string;
	live?: boolean;
	images?: { data: string; mime: string }[];
	audio?: { data: string; mime: string };
	thinking?: string;
	temperature?: number;
}

export type WireRequest = (
	path: string,
	body: unknown,
	signal?: AbortSignal,
	method?: string,
) => Promise<Record<string, unknown>>;

export class AIError extends Error {
	constructor(
		message: string,
		readonly status = 0,
		readonly wait?: number,
		readonly daily = false,
	) {
		super(message);
	}
}

export const retryDelay = (
	error: unknown,
	attempt: number,
	live = false,
): number | null => {
	if (!(error instanceof AIError) || attempt >= 2 || error.daily) return null;
	if (error.status !== 429 && error.status < 500) return null;
	const fallback = error.status === 429 ? [20, 40][attempt]! : [5, 10][attempt]!;
	return Math.min(error.wait ?? fallback, live ? 15 : 60) * 1000;
};

export const abortableDelay = (
	milliseconds: number,
	signal?: AbortSignal,
): Promise<void> => {
	signal?.throwIfAborted();
	return new Promise((resolve, reject) => {
		const finish = () => {
			signal?.removeEventListener("abort", onAbort);
			resolve();
		};
		const timer = setTimeout(finish, milliseconds);
		const onAbort = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			reject(signal?.reason);
		};
		signal?.addEventListener("abort", onAbort, { once: true });
	});
};

export const obj = (v: unknown): Record<string, unknown> =>
	v !== null && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: {};

export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const redact = (text: string, key: string) =>
	key ? text.replaceAll(key, "[secret]") : text;

export const parseJSON = (text: string): unknown => {
	const clean = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
	let got: unknown;
	try {
		got = JSON.parse(clean);
	} catch {
		let depth = 0,
			start = -1,
			quoted = false,
			escape = false;
		for (let i = 0; i < clean.length; i++) {
			const c = clean[i];
			if (quoted) {
				if (escape) escape = false;
				else if (c === "\\") escape = true;
				else if (c === '"') quoted = false;
				continue;
			}
			if (c === '"') {
				quoted = true;
				continue;
			}
			if (c === "{" || c === "[") {
				if (depth++ === 0) start = i;
			} else if ((c === "}" || c === "]") && --depth === 0 && start >= 0) {
				try {
					got = JSON.parse(clean.slice(start, i + 1));
					break;
				} catch {
					start = -1;
				}
			}
		}
		if (got === undefined) throw new Error("AI returned no usable JSON");
	}
	return obj(got).items ?? got;
};

export const eventsJSON = (text: string): Record<string, unknown> => {
	let content = "";
	let usage: unknown = {};
	const calls = new Map<number, string>();
	for (const line of text.split("\n")) {
		const trimmed = line.trim();
		if (!trimmed.startsWith("data:")) continue;
		let d: Record<string, unknown>;
		try {
			d = obj(JSON.parse(trimmed.slice(5)));
		} catch {
			continue;
		}
		usage = d.usage ?? usage;
		for (const c of arr(d.choices)) {
			const ch = obj(c);
			for (const p of [obj(ch.delta), obj(ch.message)]) {
				if (typeof p.content === "string") content += p.content;
				for (const t of arr(p.tool_calls)) {
					const call = obj(t);
					const i = Number(call.index ?? 0);
					calls.set(i, (calls.get(i) ?? "") + String(obj(call.function).arguments ?? ""));
				}
			}
		}
	}
	return {
		choices: [{ message: { content: content || [...calls.values()].join("") } }],
		usage,
	};
};

export const audioModelsFor = (
	config: AIConfig,
	env: Record<string, string | undefined> = process.env,
) => {
	if (config.provider !== "gemini") return [];
	const override =
		config.provider === normalizeProvider(env.CUTSY_AI_PROVIDER ?? "")
			? (env.CUTSY_AI_AUDIO_MODELS ?? "")
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean)
			: [];
	return override.length ? override : [...config.models];
};

export const busyAI = (error: unknown) =>
	/\bHTTP 5\d\d\b/.test(error instanceof Error ? error.message : String(error));

export const explainAI = (error: unknown, config: AIConfig, about = "") => {
	const text = error instanceof Error ? error.message : String(error);
	const low = text.toLowerCase();
	const who = normalizeProvider(about || config.provider);
	const service = providers[who as Provider]?.label ?? "The AI service";
	const name = config.models[0] ?? "?";
	const status = text.match(/^HTTP (\d{3})\b/)?.[1] ?? "";
	if (busyAI(error))
		return `${service} is very busy right now. Try again in a minute, or pick another model.`;
	if (
		status === "401" ||
		status === "403" ||
		["api key", "api_key", "unauthorized", "permission"].some((s) => low.includes(s))
	)
		return `${service} refused the key. Paste a working key on the AI page.`;
	if (
		["no longer available", "deprecated", "retired", "discontinued"].some((s) =>
			low.includes(s),
		)
	)
		return `${service} has retired "${name}" (or it isn't available to new keys). Open the AI page, press Find models and pick a newer model.`;
	if (
		(status === "404" && low.includes("model")) ||
		(!status &&
			["404", "not found", "does not exist", "unknown model", "not_found"].some((s) =>
				low.includes(s),
			)) ||
		(status && low.includes("is not found for api version"))
	)
		return `${service} doesn't know the model "${name}". Open the AI page, press Find models and pick one from the list.`;
	if (["429", "quota", "rate limit", "exhausted"].some((s) => low.includes(s)))
		return `${service} says the key has hit its limit or has no credit left. Check the account with ${service}, or try again later.`;
	if (
		[
			"connect",
			"timed out",
			"timeout",
			"getaddrinfo",
			"refused",
			"nodename",
			"servname",
			"nameresolutionerror",
			"name resolution",
		].some((s) => low.includes(s))
	)
		return `Cutsy couldn't reach ${service}. Check the internet connection${who === "ollama" ? " and that Ollama is running." : "."}`;
	return "";
};

// Serving constraints can explode Gemini's grammar state count; validate bounds locally with Zod.
const localConstraints = new Set(
	"$schema minItems maxItems minLength maxLength pattern minimum maximum exclusiveMinimum exclusiveMaximum multipleOf format".split(
		" ",
	),
);

const geminiSchema = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(geminiSchema);
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(
		Object.entries(value)
			.filter(([key]) => !localConstraints.has(key))
			.map(([key, child]) => [
				key,
				key === "properties" && child && typeof child === "object"
					? Object.fromEntries(
							Object.entries(child).map(([name, schema]) => [name, geminiSchema(schema)]),
						)
					: geminiSchema(child),
			]),
	);
};

export const callWire = async (
	wire: "gemini" | "anthropic" | "openai",
	request: WireRequest,
	model: string,
	prompt: string,
	wrapped: string,
	jsonSchema: unknown,
	options: GenerateOptions,
): Promise<{ text: string; input: number; output: number }> => {
	if (wire === "gemini") {
		const parts: unknown[] = [
			...(options.images ?? []).map((i) => ({
				inlineData: { mimeType: i.mime, data: i.data },
			})),
			...(options.audio
				? [{ inlineData: { mimeType: options.audio.mime, data: options.audio.data } }]
				: []),
			{ text: prompt },
		];
		const gen: Record<string, unknown> = {
			temperature: options.temperature ?? 0.4,
			responseMimeType: "application/json",
			responseJsonSchema: geminiSchema(jsonSchema),
		};
		if (options.thinking)
			gen.thinkingConfig = /^\d+$/.test(options.thinking)
				? { thinkingBudget: Number(options.thinking) }
				: { thinkingLevel: options.thinking };
		let d: Record<string, unknown>;
		try {
			d = await request(
				`/${model.replace(/^models\//, "")}:generateContent`,
				{ contents: [{ role: "user", parts }], generationConfig: gen },
				options.signal,
			);
		} catch (e) {
			if (
				!(e instanceof AIError) ||
				![400, 422].includes(e.status) ||
				/api.key/i.test(e.message)
			)
				throw e;
			parts[parts.length - 1] = { text: wrapped };
			d = await request(
				`/${model}:generateContent`,
				{ contents: [{ role: "user", parts }] },
				options.signal,
			);
		}
		const text = arr(obj(obj(arr(d.candidates)[0]).content).parts)
			.map((x) => String(obj(x).text ?? ""))
			.join("");
		const u = obj(d.usageMetadata);
		const input = Number(u.promptTokenCount ?? 0);
		return { text, input, output: Math.max(0, Number(u.totalTokenCount ?? 0) - input) };
	}

	if (wire === "anthropic") {
		const d = await request(
			"/messages",
			{
				model,
				max_tokens: 8192,
				temperature: options.temperature ?? 0.4,
				messages: [
					{
						role: "user",
						content: [
							...(options.images ?? []).map((i) => ({
								type: "image",
								source: { type: "base64", media_type: i.mime, data: i.data },
							})),
							{ type: "text", text: wrapped },
						],
					},
				],
			},
			options.signal,
		);
		const text = arr(d.content)
			.filter((x) => obj(x).type === "text")
			.map((x) => String(obj(x).text ?? ""))
			.join("");
		const u = obj(d.usage);
		return {
			text,
			input: Number(u.input_tokens ?? 0),
			output: Number(u.output_tokens ?? 0),
		};
	}

	const content = options.images?.length
		? [
				{ type: "text", text: wrapped },
				...options.images.map((i) => ({
					type: "image_url",
					image_url: { url: `data:${i.mime};base64,${i.data}` },
				})),
			]
		: wrapped;
	let response: Record<string, unknown> | undefined;
	let last: unknown;
	for (const extra of [
		{ temperature: options.temperature ?? 0.4, response_format: { type: "json_object" } },
		{ response_format: { type: "json_object" } },
		{},
	]) {
		try {
			response = await request(
				"/chat/completions",
				{ model, messages: [{ role: "user", content }], stream: false, ...extra },
				options.signal,
			);
			break;
		} catch (e) {
			if (!(e instanceof AIError) || ![400, 422].includes(e.status)) throw e;
			last = e;
		}
	}
	if (!response) throw last;
	const msg = obj(obj(arr(response.choices)[0]).message);
	const u = obj(response.usage);
	return {
		text: String(
			msg.content || obj(obj(arr(msg.tool_calls)[0]).function).arguments || "",
		),
		input: Number(u.prompt_tokens ?? 0),
		output: Number(u.completion_tokens ?? 0),
	};
};
