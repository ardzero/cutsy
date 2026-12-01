import { geminiSchema } from "./schema";
import { obj, arr } from "./parsing";
import { AIError } from "./retry";
import type { WireCall } from "./wire";
export const geminiCall: WireCall = async (
	request,
	model,
	prompt,
	wrapped,
	jsonSchema,
	options,
) => {
	let d: Record<string, unknown>;
	let text = "";
	let input = 0;
	let output = 0;

	const parts: unknown[] = [
		...(options.images ?? []).map((i) => ({
			inlineData: { mimeType: i.mime, data: i.data },
		})),
		...(options.audio
			? [
					{
						inlineData: {
							mimeType: options.audio.mime,
							data: options.audio.data,
						},
					},
				]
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
	try {
		d = await request(
			`/${model.replace(/^models\//, "")}:generateContent`,
			{ contents: [{ role: "user", parts }], generationConfig: gen },
			options.signal,
		);
	} catch (e) {
		if (
			e instanceof AIError &&
			[400, 422].includes(e.status) &&
			!/api.key/i.test(e.message)
		) {
			parts[parts.length - 1] = { text: wrapped };
			d = await request(
				`/${model}:generateContent`,
				{ contents: [{ role: "user", parts }] },
				options.signal,
			);
		} else throw e;
	}
	const candidate = obj(arr(d.candidates)[0]);
	text = arr(obj(candidate.content).parts)
		.map((x) => String(obj(x).text ?? ""))
		.join("");
	const u = obj(d.usageMetadata);
	input = Number(u.promptTokenCount ?? 0);
	output = Math.max(0, Number(u.totalTokenCount ?? 0) - input);

	return { text, input, output };
};
