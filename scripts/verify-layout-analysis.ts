import { mkdirSync, cpSync } from "node:fs";
import { resolve, join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Tools, loadManifest } from "../src/bun/backend/tools";
import { run } from "../src/bun/backend/process";
import { findAI } from "../src/bun/backend/camera-ai";
import { AIClient } from "../src/bun/backend/ai";
import { z } from "zod";
import { planSplit } from "../src/bun/backend/split-plan";
import { Renderer } from "../src/bun/backend/render";
import { cleanLook } from "../src/shared/templates";
import { styleSchema, type Clip } from "../src/shared/model";
import { motionMap, staticRanges, rejectStatic } from "../src/bun/backend/quality";
import { detectFaces } from "../src/bun/backend/face-detector";
import referenceBoxes from "../tests/fixtures/faces/boxes.json";
const folder = resolve("/private/tmp/cutsy-layout-analysis");
mkdirSync(folder, { recursive: true });
const store = new Store(join(folder, "data")),
	tools = new Tools(store, await loadManifest(resolve("assets/tool-manifest.json")));
cpSync(resolve("assets/fonts"), join(store.root, "fonts"), { recursive: true });
await tools.install("ffmpeg");
await tools.install("face-detector");
const ffmpeg = tools.path("ffmpeg"),
	signal = AbortSignal.timeout(600000),
	portrait = resolve("tests/fixtures/faces/astronaut.png");
const raw = join(folder, "portrait.bgr");
await run(
	[
		ffmpeg,
		"-y",
		"-v",
		"error",
		"-i",
		portrait,
		"-f",
		"rawvideo",
		"-pix_fmt",
		"bgr24",
		raw,
	],
	{ signal },
);
const boxes = await detectFaces(tools, await Bun.file(raw).bytes(), 512, 512, signal);
if (boxes.length !== 1) throw new Error(`Expected one face, got ${boxes.length}`);
const reference = referenceBoxes[0]!;
const difference = boxes[0]!.map((v, i) => Math.abs(v - reference[i]!));
if (difference.some((v) => v > 30))
	throw new Error(`Face box tolerance exceeded: ${difference}`);
console.log(JSON.stringify({ boxes, reference, difference }));
const source = join(folder, "speakers.mp4"),
	camera = join(folder, "camera.mp4"),
	still = join(folder, "static.mp4");
await run(
	[
		ffmpeg,
		"-y",
		"-v",
		"error",
		"-loop",
		"1",
		"-i",
		portrait,
		"-filter_complex",
		"[0:v]scale=420:420,split=3[a][b][c];color=c=0x303030:s=1280x720:r=30:d=4[bg];[bg][a]overlay=80:180:enable='lt(t,2)'[one];[one][b]overlay=800:180:enable='lt(t,2)'[two];[two][c]overlay=450:180:enable='gte(t,2)'[out]",
		"-map",
		"[out]",
		"-t",
		"4",
		"-c:v",
		"libx264",
		"-pix_fmt",
		"yuv420p",
		source,
	],
	{ signal },
);
await run(
	[
		ffmpeg,
		"-y",
		"-v",
		"error",
		"-f",
		"lavfi",
		"-i",
		"testsrc2=s=1280x720:r=30:d=4",
		"-loop",
		"1",
		"-i",
		portrait,
		"-filter_complex",
		"[1:v]scale=280:280[cam];[0:v][cam]overlay=0:0",
		"-t",
		"4",
		"-c:v",
		"libx264",
		"-pix_fmt",
		"yuv420p",
		camera,
	],
	{ signal },
);
await run(
	[
		ffmpeg,
		"-y",
		"-v",
		"error",
		"-f",
		"lavfi",
		"-i",
		"color=c=gray:s=640x360:r=30:d=10",
		"-c:v",
		"libx264",
		still,
	],
	{ signal },
);
const ranges = staticRanges(await motionMap(tools, still, signal));
if (!rejectStatic(0, 10, ranges)) throw new Error("Static clip was not rejected");

const speakerPlan = await planSplit(tools, source, 0, 4, 1280, 720, signal);
if (speakerPlan?.segments.map((segment) => segment.mode).join(",") !== "split,full")
	throw new Error("Speaker fixture did not exercise split-to-full transition");
const mockAI = new AIClient(store);
mockAI.generate = async <T>(_prompt: string, schema: z.ZodType<T>): Promise<T> =>
	schema.parse({ found: true, box_2d: [0, 0, 389, 219] });
const aiCamera = await findAI(tools, [camera], signal, mockAI);
if (!aiCamera.looked || !aiCamera.box || Math.abs(aiCamera.box.w - 280 / 1280) > 0.02)
	throw new Error("Mocked AI camera did not snap to the source border");
const renderer = new Renderer(tools);
for (const [id, path, layout] of [
	["speakers", source, "podcast"],
	["camera", camera, "blur"],
] as const) {
	const clip: Clip = {
		id,
		jobId: "fixture",
		start: 0,
		end: 4,
		title: id,
		hook: "",
		reason: "",
		description: "",
		hashtags: [],
		score: 80,
		category: "other",
		highlight_words: [],
		words: [],
		style: styleSchema.parse({
			captions: false,
			hook: false,
			look: cleanLook(
				layout === "podcast"
					? { layout }
					: { layout, cam: { x: 0, y: 0, w: 100, h: 35 } },
			),
		}),
		state: "queued",
		revision: 1,
		renderedRevision: 0,
		file: null,
		error: null,
	};
	const output = await renderer.render(path, clip, folder, signal, () => {});
	for (const time of [1, 3])
		await run(
			[
				ffmpeg,
				"-y",
				"-v",
				"error",
				"-ss",
				String(time),
				"-i",
				output,
				"-frames:v",
				"1",
				join(folder, `${id}-${time}.png`),
			],
			{ signal },
		);
}
await Bun.write(
	join(folder, "report.json"),
	JSON.stringify(
		{ boxes, reference, difference, ranges, staticRejected: true, speakerPlan, aiCamera },
		null,
		2,
	),
);
store.close();
