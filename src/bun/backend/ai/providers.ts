import { z } from "zod";

import { providers, type Provider } from "../../../shared/providers";
export { providers, type Provider } from "../../../shared/providers";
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
