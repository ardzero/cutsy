import { normalizeProvider, type AIConfig } from "./providers";
export const purposeModels = (
	config: AIConfig,
	kind: "audio" | "fix",
	env: Record<string, string | undefined> = process.env,
) => {
	if (kind === "audio" && config.provider !== "gemini") return [];
	const current = config.provider === normalizeProvider(env.CUTSY_AI_PROVIDER ?? "");
	const override = current
		? (env[kind === "audio" ? "CUTSY_AI_AUDIO_MODELS" : "CUTSY_AI_FIX_MODELS"] ?? "")
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean)
		: [];
	return override.length ? override : [...config.models];
};
export const fixThinking = (
	config: AIConfig,
	env: Record<string, string | undefined> = process.env,
) =>
	config.provider === "gemini" &&
	config.provider === normalizeProvider(env.CUTSY_AI_PROVIDER ?? "")
		? (env.CUTSY_AI_FIX_THINKING ?? "").trim()
		: "";
