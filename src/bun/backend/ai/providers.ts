import { z } from "zod";

export const providers = {
	gemini: {
		label: "Google AI Studio / Gemini",
		url: "https://generativelanguage.googleapis.com/v1beta/models",
		wire: "gemini",
	},
	openai: { label: "OpenAI", url: "https://api.openai.com/v1", wire: "openai" },
	xai: { label: "Grok", url: "https://api.x.ai/v1", wire: "openai" },
	groq: { label: "Groq", url: "https://api.groq.com/openai/v1", wire: "openai" },
	openrouter: {
		label: "OpenRouter",
		url: "https://openrouter.ai/api/v1",
		wire: "openai",
	},
	anthropic: { label: "Claude", url: "https://api.anthropic.com/v1", wire: "anthropic" },
	deepseek: { label: "DeepSeek", url: "https://api.deepseek.com/v1", wire: "openai" },
	mistral: { label: "Mistral", url: "https://api.mistral.ai/v1", wire: "openai" },
	together: { label: "Together AI", url: "https://api.together.xyz/v1", wire: "openai" },
	fireworks: {
		label: "Fireworks AI",
		url: "https://api.fireworks.ai/inference/v1",
		wire: "openai",
	},
	cerebras: { label: "Cerebras", url: "https://api.cerebras.ai/v1", wire: "openai" },
	nvidia: { label: "NVIDIA", url: "https://integrate.api.nvidia.com/v1", wire: "openai" },
	moonshot: {
		label: "Moonshot / Kimi",
		url: "https://api.moonshot.ai/v1",
		wire: "openai",
	},
	qwen: {
		label: "Qwen",
		url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
		wire: "openai",
	},
	lmstudio: { label: "LM Studio", url: "http://127.0.0.1:1234/v1", wire: "openai" },
	ollama: { label: "Ollama", url: "http://127.0.0.1:11434/v1", wire: "openai" },
	custom: { label: "Custom OpenAI-compatible", url: "", wire: "openai" },
} as const;
export type Provider = keyof typeof providers;
export const providerAliases: Record<string, Provider> = {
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
