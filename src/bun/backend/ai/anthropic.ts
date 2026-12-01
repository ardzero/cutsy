import { obj, arr } from "./parsing";
import type { WireCall } from "./wire";
export const anthropicCall: WireCall = async (
	request,
	model,
	prompt,
	wrapped,
	jsonSchema,
	options,
) => {
	void prompt;
	void jsonSchema;
	let d: Record<string, unknown>;
	let text = "";
	let input = 0;
	let output = 0;

	d = await request(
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
	text = arr(d.content)
		.filter((x) => obj(x).type === "text")
		.map((x) => String(obj(x).text ?? ""))
		.join("");
	const u = obj(d.usage);
	input = Number(u.input_tokens ?? 0);
	output = Number(u.output_tokens ?? 0);

	return { text, input, output };
};
