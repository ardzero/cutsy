import { Store } from "../src/bun/backend/store";
import { Tools, loadManifest } from "../src/bun/backend/tools";
import { run } from "../src/bun/backend/process";
import { optionsSchema, type Job } from "../src/shared/model";
import { join, resolve } from "node:path";
import { mkdirSync } from "node:fs";
const root = process.env.CUTSY_VERIFY_ROOT ?? "/private/tmp/cutsy-production-check";
const store = new Store(root);
const tools = new Tools(store, await loadManifest(resolve("assets/tool-manifest.json")));
const source = join(root, "synthetic-35-minutes.mp4");
await run([
	tools.path("ffmpeg"),
	"-v",
	"error",
	"-y",
	"-f",
	"lavfi",
	"-i",
	"color=c=gray:size=160x90:rate=1",
	"-f",
	"lavfi",
	"-i",
	"sine=frequency=440:sample_rate=16000",
	"-t",
	"2102",
	"-c:v",
	"libx264",
	"-preset",
	"ultrafast",
	"-c:a",
	"aac",
	"-b:a",
	"32k",
	source,
]);
let windows = 0,
	captionCalls = 0;
const prompts: string[] = [];
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const body = (await request.json()) as { messages?: { content: string }[] };
		const prompt = body.messages?.[0]?.content ?? "";
		const captionWords = [...prompt.matchAll(/^\d+: (.*)$/gm)].map((match) => match[1]);
		let content: string;
		if (captionWords.length) {
			captionCalls++;
			content = JSON.stringify({ items: captionWords });
		} else {
			windows++;
			prompts.push(prompt);
			const stamps = [...prompt.matchAll(/^\[([\d.]+)\]/gm)].map((match) =>
				Number(match[1]),
			);
			const from = Math.min(...stamps);
			if (from >= 840 && from < 1680) content = "fixture intentionally invalid JSON";
			else {
				const start = from >= 1680 ? 1700 : 100;
				content = JSON.stringify({
					items: [
						{
							start,
							end: start + 21,
							score: 80,
							hook: "A synthetic test moment",
							title: `Fixture window ${windows}`,
							description:
								"Synthetic transcript and tone; this does not verify real picking quality.",
							hashtags: ["fixture"],
							category: "story",
							reason: "Fixture boundary test",
						},
					],
				});
			}
		}
		return Response.json({
			choices: [{ message: { content } }],
			usage: { prompt_tokens: 20, completion_tokens: 10 },
		});
	},
});
store.set("ai", {
	provider: "custom",
	models: ["fixture-model"],
	baseUrl: `http://127.0.0.1:${server.port}/v1`,
});
const id = crypto.randomUUID(),
	folder = join(root, "jobs", id);
mkdirSync(folder, { recursive: true });
const words = Array.from({ length: 1051 }, (_, i) => ({
	w: i % 5 === 4 ? "done." : "word",
	s: i * 2,
	e: i * 2 + 1,
}));
await Bun.write(join(folder, "words.json"), JSON.stringify(words));
const job: Job = {
	id,
	title: "35-minute window fixture",
	source,
	kind: "file",
	state: "queued",
	stage: "Waiting",
	progress: 0,
	options: optionsSchema.parse({ maxClips: 6 }),
	checkpoint: { source, transcribed: true },
	error: null,
	createdAt: Date.now(),
	updatedAt: Date.now(),
};
store.saveJob(job);
console.log(
	`Seeded long-window fixture ${id}; transcript is synthetic, ASR deliberately checkpointed`,
);
try {
	let complete = false;
	for (let attempt = 0; attempt < 360; attempt++) {
		const current = store.job(id)!;
		if (["succeeded", "failed", "cancelled"].includes(current.state)) {
			const clips = store.clips(id);
			const report = {
				state: current.state,
				error: current.error,
				sourceDuration: current.checkpoint.duration,
				transcript: "synthetic checkpoint, not ASR verification",
				windows,
				captionCalls,
				note: current.checkpoint.aiNote,
				clips: clips.map((clip) => ({
					start: clip.start,
					end: clip.end,
					state: clip.state,
					file: clip.file,
				})),
				prompts,
			};
			await Bun.write(
				join(root, "long-core-report.json"),
				JSON.stringify(report, null, 2),
			);
			console.log(JSON.stringify({ ...report, prompts: undefined }));
			if (current.state !== "succeeded" || windows !== 3 || clips.length !== 2)
				throw new Error("Long-window packaged fixture failed");
			complete = true;
			break;
		}
		await Bun.sleep(500);
	}
	if (!complete) throw new Error("Long-window packaged fixture timed out");
} finally {
	server.stop(true);
	store.close();
}
