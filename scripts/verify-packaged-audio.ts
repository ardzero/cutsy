import { Store } from "../src/bun/backend/store";
import { optionsSchema } from "../src/shared/model";
import { join } from "node:path";
const root = process.env.CUTSY_VERIFY_ROOT ?? "/private/tmp/cutsy-production-check";
if (!root.startsWith("/private/tmp/"))
	throw new Error("Audio verification needs an isolated temporary workspace");
const keychain = { service: "com.ardzero.cutsy.ai", name: "gemini" };
if (await Bun.secrets.get(keychain)) {
	console.log(
		"Skipped packaged audio fixture: an existing Gemini key must not be overwritten",
	);
	process.exit(0);
}
const store = new Store(root),
	previous = store.get("ai", {});
const token = "cutsy-public-synthetic-fixture-token";
const timingEnabled = process.env.CUTSY_VERIFY_TIMING === "1";
let timingCalls = 0;
let timingWords: { w: string; s: number; e: number }[] = [];
let audioCalls = 0,
	calls = 0;
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		if (request.headers.get("x-goog-api-key") !== token)
			return new Response("Fixture header missing", { status: 401 });
		if (new URL(request.url).pathname.endsWith("/interactions")) {
			timingCalls++;
			return Response.json({
				steps: [
					{
						content: [
							{
								annotations: timingWords.map((word) => ({
									type: "word_info",
									text: word.w,
									start_offset: `${word.s}s`,
									end_offset: `${word.e}s`,
								})),
							},
						],
					},
				],
				usage: { total_input_tokens: 20, total_output_tokens: 10 },
			});
		}
		const body = (await request.json()) as {
			contents: {
				parts: { text?: string; inlineData?: { data: string; mimeType: string } }[];
			}[];
		};
		const parts = body.contents[0]?.parts ?? [];
		const prompt = parts.map((part) => part.text ?? "").join("");
		const audio = parts.find((part) => part.inlineData)?.inlineData;
		let items: unknown;
		if (audio) {
			audioCalls++;
			if (Buffer.from(audio.data, "base64").length < 16000)
				throw new Error("Fixture received no meaningful audio stretch");
			const phrases = [...prompt.matchAll(/^\[([\d.]+)-([\d.]+)\] (.+)$/gm)].map(
				(match) => ({ start: Number(match[1]), end: Number(match[2]), text: match[3] }),
			);
			timingWords = phrases.flatMap((phrase) => {
				const words = phrase.text.split(/\s+/);
				const span = (phrase.end - phrase.start) / words.length;
				return words.map((w, i) => ({
					w,
					s: phrase.start + i * span,
					e: phrase.start + (i + 1) * span,
				}));
			});
			items = {
				start: 0,
				end: 7.2,
				spoken: timingEnabled ? "es" : "en",
				language: timingEnabled ? "es" : "en",
				payoff: "Synthetic audio fixture",
				payoff_end: 7.2,
				phrases,
				hook: "A synthetic listening fixture",
			};
		} else {
			const words = [...prompt.matchAll(/^\d+: (.*)$/gm)].map((match) => match[1]);
			items = words.length
				? words
				: [
						{
							start: 0,
							end: 7.2,
							score: 80,
							title: "Synthetic audio fixture",
							hook: "A synthetic fixture heading",
							description: "Loopback protocol fixture, not live Gemini.",
							hashtags: ["fixture"],
							category: "story",
						},
					];
		}
		calls++;
		return Response.json({
			candidates: [{ content: { parts: [{ text: JSON.stringify(items) }] } }],
			usageMetadata: { promptTokenCount: 20, totalTokenCount: 30 },
		});
	},
});
let installed = false;
try {
	await Bun.secrets.set({ ...keychain, value: token });
	installed = true;
	store.set("ai", {
		provider: "gemini",
		models: ["fixture-model"],
		baseUrl: `http://127.0.0.1:${server.port}/models`,
	});
	const job = store.createJob(
		join(root, "synthetic-speech.mp4"),
		"file",
		optionsSchema.parse({
			minLength: 5,
			maxLength: 10,
			maxClips: 1,
			hookText: "Visit @creator example.com",
			descriptionText: "https://example.com\n@creator #campaign",
		}),
		"Packaged Gemini-protocol fixture",
	);
	console.log(
		`Seeded packaged audio fixture ${job.id}; only loopback receives the synthetic token`,
	);
	let done = false;
	for (let attempt = 0; attempt < 360; attempt++) {
		const current = store.job(job.id)!;
		if (["succeeded", "failed", "cancelled"].includes(current.state)) {
			const clips = store.clips(job.id);
			const report = {
				state: current.state,
				error: current.error,
				calls,
				audioCalls,
				timingCalls,
				clips: clips.map((clip) => ({
					id: clip.id,
					state: clip.state,
					heard: Boolean(clip.heard),
					words: clip.words.length,
					hook: clip.hook,
					description: clip.description,
					file: clip.file,
				})),
				service: "loopback Gemini-protocol fixture, not live verified: Gemini",
			};
			await Bun.write(
				join(root, "audio-fixture-report.json"),
				JSON.stringify(report, null, 2),
			);
			console.log(JSON.stringify(report));
			if (
				current.state !== "succeeded" ||
				audioCalls !== 1 ||
				(timingEnabled && timingCalls !== 1) ||
				!clips[0]?.heard ||
				clips[0]?.hook !== "Visit @creator example.com" ||
				clips[0]?.description !== "https://example.com\n@creator #campaign" ||
				!clips[0].file
			)
				throw new Error("Packaged audio fixture failed");
			done = true;
			break;
		}
		await Bun.sleep(500);
	}
	if (!done) throw new Error("Packaged audio fixture timed out");
} finally {
	store.set("ai", previous);
	if (installed && (await Bun.secrets.get(keychain)) === token)
		await Bun.secrets.delete(keychain);
	server.stop(true);
	store.close();
}
