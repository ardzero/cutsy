import { createHash } from "node:crypto";

const excluded = [
	"whisper",
	"tts",
	"transcribe",
	"speech",
	"audio",
	"realtime",
	"dall-e",
	"image",
	"imagen",
	"veo-",
	"sora",
	"lyria",
	"banana",
	"robotics",
	"embed",
	"moderation",
	"guard",
	"rerank",
	"babbage",
	"davinci",
	"-search",
	"computer-use",
	"aqa",
];
export const writesText = (id: string) =>
	!excluded.some((part) => id.toLowerCase().includes(part));
const rank = (id: string) => {
	const low = id.toLowerCase(),
		parts = low.split(/[-_/:.@\s]+/);
	return {
		unfinished: Number(
			parts.some((p) => ["preview", "exp", "experimental", "beta", "alpha"].includes(p)),
		),
		cheap:
			low.includes("flash-lite") ||
			parts.some((p) =>
				["mini", "haiku", "nano", "small", "instant", "lite", "8b"].includes(p),
			)
				? 0
				: parts.some((p) => ["flash", "fast", "turbo"].includes(p))
					? 1
					: 2,
		nums: (low.match(/\d+(?:\.\d+)?/g) ?? ["0"]).slice(0, 2).map(Number),
		low,
	};
};
export const modelPolicy = (ids: string[]) =>
	[...new Set(ids.filter((id) => id && writesText(id)))]
		.map((id) => ({ id, r: rank(id) }))
		.sort((a, b) => {
			if (a.r.unfinished !== b.r.unfinished) return a.r.unfinished - b.r.unfinished;
			if (a.r.cheap !== b.r.cheap) return a.r.cheap - b.r.cheap;
			for (let i = 0; i < Math.min(a.r.nums.length, b.r.nums.length); i++)
				if (a.r.nums[i] !== b.r.nums[i]) return b.r.nums[i]! - a.r.nums[i]!;
			return (
				a.r.nums.length - b.r.nums.length ||
				(a.r.low < b.r.low ? -1 : a.r.low > b.r.low ? 1 : 0)
			);
		})
		.slice(0, 400)
		.map((item) => item.id);
export class ModelProbes {
	private cache = new Map<string, { at: number; models: string[] }>();
	constructor(
		readonly fetcher: (
			input: RequestInfo | URL,
			init?: RequestInit,
		) => Promise<Response> = fetch,
		readonly now = Date.now,
	) {}
	async usable(found: string[], base: string, key: string, signal?: AbortSignal) {
		const mark = base + createHash("sha256").update(key).digest("hex");
		const had = this.cache.get(mark);
		if (had && this.now() - had.at < 3600000) return [...had.models];
		const codes: number[] = [];
		let next = 0;
		const timeout = AbortSignal.any([
			AbortSignal.timeout(6000),
			...(signal ? [signal] : []),
		]);
		await Promise.all(
			Array.from({ length: Math.min(32, found.length) }, async () => {
				while (next < Math.min(60, found.length)) {
					const i = next++;
					try {
						const r = await this.fetcher(
							base.replace(/\/$/, "") +
								"/" +
								found[i]!.replace(/^models\//, "") +
								":generateContent",
							{
								method: "POST",
								headers: { "Content-Type": "application/json", "x-goog-api-key": key },
								body: JSON.stringify({
									contents: [{ parts: [{ text: "ok" }] }],
									generationConfig: { maxOutputTokens: 1 },
								}),
								signal: timeout,
							},
						);
						codes[i] = r.status;
						await r.body?.cancel();
					} catch {
						codes[i] = 0;
					}
				}
			}),
		);
		signal?.throwIfAborted();
		const good = found.slice(0, 60).filter((_, i) => codes[i] === 200);
		const busy = found.slice(0, 60).filter((_, i) => codes[i] === 0 || codes[i]! >= 500);
		if (!good.length && !busy.length && codes.includes(429))
			throw new Error("HTTP 429 The key has hit its limit for now.");
		const models = [...good, ...busy];
		this.cache.set(mark, { at: this.now(), models });
		return [...models];
	}
}
