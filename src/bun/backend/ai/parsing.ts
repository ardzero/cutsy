export const obj = (v: unknown): Record<string, unknown> =>
	v !== null && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: {};
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const redact = (text: string, key: string) =>
	key ? text.replaceAll(key, "[secret]") : text;
export function parseJSON(text: string): unknown {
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
			} else if (c === "}" || c === "]") {
				if (--depth === 0 && start >= 0) {
					try {
						got = JSON.parse(clean.slice(start, i + 1));
						break;
					} catch {
						start = -1;
					}
				}
			}
		}
		if (got === undefined) throw new Error("AI returned no usable JSON");
	}
	return obj(got).items ?? got;
}
export function eventsJSON(text: string): Record<string, unknown> {
	let content = "";
	let usage: unknown = {};
	const calls = new Map<number, string>();
	for (const line of text.split("\n")) {
		if (!line.trim().startsWith("data:")) continue;
		let d: Record<string, unknown>;
		try {
			d = obj(JSON.parse(line.trim().slice(5)));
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
}
