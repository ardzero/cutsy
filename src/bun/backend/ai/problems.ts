import { normalizeProvider, type AIConfig, type Provider } from "./providers";
export const busyAI = (error: unknown) =>
	/\bHTTP 5\d\d\b/.test(error instanceof Error ? error.message : String(error));
const names: Record<Provider, string> = {
	gemini: "Gemini",
	openai: "OpenAI",
	xai: "Grok",
	groq: "Groq",
	openrouter: "OpenRouter",
	anthropic: "Claude",
	deepseek: "DeepSeek",
	mistral: "Mistral",
	together: "Together AI",
	fireworks: "Fireworks AI",
	cerebras: "Cerebras",
	nvidia: "NVIDIA",
	moonshot: "Moonshot (Kimi)",
	qwen: "Qwen (Alibaba)",
	lmstudio: "LM Studio (on this machine)",
	ollama: "Ollama (on this machine)",
	custom: "Custom (OpenAI-compatible)",
};
export const explainAI = (error: unknown, config: AIConfig, about = "") => {
	const text = error instanceof Error ? error.message : String(error),
		low = text.toLowerCase();
	const who = normalizeProvider(about || config.provider),
		service = names[who as Provider] ?? "The AI service",
		name = config.models[0] ?? "?";
	const status = text.match(/^HTTP (\d{3})\b/)?.[1] ?? "";
	if (busyAI(error))
		return (
			service + " is very busy right now. Try again in a minute, or pick another model."
		);
	if (
		["401", "403"].includes(status) ||
		["api key", "api_key", "unauthorized", "permission"].some((s) => low.includes(s))
	)
		return service + " refused the key. Paste a working key on the AI page.";
	if (
		["no longer available", "deprecated", "retired", "discontinued"].some((s) =>
			low.includes(s),
		)
	)
		return (
			service +
			' has retired "' +
			name +
			"\" (or it isn't available to new keys). Open the AI page, press Find models and pick a newer model."
		);
	if (
		(status === "404" && low.includes("model")) ||
		(!status &&
			["404", "not found", "does not exist", "unknown model", "not_found"].some((s) =>
				low.includes(s),
			)) ||
		(status && low.includes("is not found for api version"))
	)
		return (
			service +
			" doesn't know the model \"" +
			name +
			'". Open the AI page, press Find models and pick one from the list.'
		);
	if (["429", "quota", "rate limit", "exhausted"].some((s) => low.includes(s)))
		return (
			service +
			" says the key has hit its limit or has no credit left. Check the account with " +
			service +
			", or try again later."
		);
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
		return (
			"Cutsy couldn't reach " +
			service +
			". Check the internet connection" +
			(who === "ollama" ? " and that Ollama is running." : ".")
		);
	return "";
};
export const pythonStringList = (values: string[]) =>
	"[" +
	values
		.map((value) => {
			const quote = value.includes("'") && !value.includes('"') ? '"' : "'";
			return (
				quote +
				value
					.replaceAll("\\", "\\\\")
					.replaceAll(quote, "\\" + quote)
					.replaceAll("\n", "\\n")
					.replaceAll("\r", "\\r")
					.replaceAll("\t", "\\t") +
				quote
			);
		})
		.join(", ") +
	"]";
