import { Store } from "../src/bun/backend/store";
import { optionsSchema } from "../src/shared/model";
import { run } from "../src/bun/backend/process";
import { Tools, loadManifest } from "../src/bun/backend/tools";
import { resolve, join } from "node:path";
const root = process.env.CUTSY_VERIFY_ROOT ?? "/private/tmp/cutsy-production-check";
const store = new Store(root);
const tools = new Tools(store, await loadManifest(resolve("assets/tool-manifest.json")));
const source = join(root, "synthetic-speech.mp4");
await run([
	tools.path("ffmpeg"),
	"-y",
	"-f",
	"lavfi",
	"-i",
	"testsrc2=size=640x360:rate=24",
	"-stream_loop",
	"4",
	"-i",
	"/private/tmp/cutsy-native-probe/tools/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/test_wavs/0.wav",
	"-shortest",
	"-c:v",
	"libx264",
	"-c:a",
	"aac",
	source,
]);
let calls = 0;
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const body = (await request.json()) as { messages?: { content: string }[] };
		const prompt = body.messages?.[0]?.content ?? "";
		const words = [...prompt.matchAll(/^\d+: (.*)$/gm)].map((match) => match[1]);
		const items = words.length
			? words
			: [
					{
						start: 0,
						end: 7.2,
						score: 80,
						hook: "A moment worth keeping",
						title: "Synthetic speech fixture",
						description: "Openly licensed model test audio over a synthetic video.",
						hashtags: ["fixture"],
						highlight_words: ["portrait"],
						reason: "Fixture clip",
						category: "story",
					},
				];
		calls++;
		return Response.json({
			choices: [{ message: { content: JSON.stringify({ items }) } }],
			usage: { prompt_tokens: 20, completion_tokens: 10 },
		});
	},
});
store.set("ai", {
	provider: "custom",
	models: ["fixture-model"],
	baseUrl: `http://127.0.0.1:${server.port}/v1`,
});
store.set("setupDone", true);
const job = store.createJob(
	source,
	"file",
	optionsSchema.parse({
		minLength: 5,
		maxLength: 10,
		maxClips: 1,
		...(process.env.CUTSY_VERIFY_RANGE ? { rangeStart: 10, rangeEnd: 30 } : {}),
	}),
	"Packaged fixture core flow",
);
console.log(`Seeded fixture job ${job.id}; waiting for packaged worker`);
const timeout = setTimeout(() => {
	console.error("Core verification timed out");
	server.stop(true);
	store.close();
	process.exit(1);
}, 180000);
const interval = setInterval(async () => {
	const current = store.job(job.id);
	if (!current || !["succeeded", "failed", "cancelled"].includes(current.state)) return;
	clearInterval(interval);
	clearTimeout(timeout);
	const clips = store.clips(job.id);
	const report = {
		state: current.state,
		error: current.error,
		clips: clips.map((clip) => ({
			id: clip.id,
			file: clip.file,
			words: clip.words.length,
			start: clip.start,
			end: clip.end,
			state: clip.state,
		})),
		calls,
	};
	await Bun.write(join(root, "core-report.json"), JSON.stringify(report, null, 2));
	console.log(JSON.stringify(report));
	server.stop(true);
	store.close();
	const rangePass =
		!process.env.CUTSY_VERIFY_RANGE || clips.every((c) => c.start >= 10 && c.end <= 30);
	process.exit(
		current.state === "succeeded" && clips.length === 1 && clips[0]?.file && rangePass
			? 0
			: 1,
	);
}, 1000);
