import { obj, arr } from "./parsing";
import { AIError } from "./retry";
import type { WireCall } from "./wire";
export const openaiCall: WireCall = async (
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
	let last: unknown;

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
	for (const extra of [
		{ temperature: options.temperature ?? 0.4, response_format: { type: "json_object" } },
		{ response_format: { type: "json_object" } },
		{},
	]) {
		try {
			response = await request(
				"/chat/completions",
				{
					model,
					messages: [{ role: "user", content }],
					stream: false,
					...extra,
				},
				options.signal,
			);
			break;
		} catch (e) {
			if (!(e instanceof AIError) || ![400, 422].includes(e.status)) throw e;
			last = e;
		}
	}
	if (!response) throw last;
	d = response;
	const msg = obj(obj(arr(d.choices)[0]).message);
	text = String(msg.content || obj(obj(arr(msg.tool_calls)[0]).function).arguments || "");
	const u = obj(d.usage);
	input = Number(u.prompt_tokens ?? 0);
	output = Number(u.completion_tokens ?? 0);

	return { text, input, output };
};
