// Serving constraints can explode Gemini's grammar state count for long transcripts.
// Retain structural guidance; validate every bound against the original Zod schema locally.
const localConstraints = new Set([
	"$schema",
	"minItems",
	"maxItems",
	"minLength",
	"maxLength",
	"pattern",
	"minimum",
	"maximum",
	"exclusiveMinimum",
	"exclusiveMaximum",
	"multipleOf",
	"format",
]);
export function geminiSchema(value: unknown): unknown {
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
}
