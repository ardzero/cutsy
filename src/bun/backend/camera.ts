import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import prompt from "../../../assets/camera-prompt.json";
import { roundEven, type Box } from "../../shared/templates";
import { AIClient } from "./ai";
import { Media } from "./media";
import { run } from "./process";
import type { Store } from "./store";
import { StyleSample } from "./style-sample";
import type { Tools } from "./tools";
import { detectFaces, readFrames, snapCameraLines } from "./vision";

const FW = 1280;
const FH = 720;

export const clean = (box: Box): Box => {
	const clamp = (v: number) => Math.max(0, Math.min(1, v));
	const x = clamp(box.x);
	const y = clamp(box.y);
	const round = (v: number) => roundEven(v * 10000) / 10000;
	return {
		x: round(x),
		y: round(y),
		w: round(Math.max(0.03, Math.min(clamp(box.w), 1 - x))),
		h: round(Math.max(0.03, Math.min(clamp(box.h), 1 - y))),
	};
};

export const corner = (
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	width: number,
	height: number,
) => {
	const left = x0 <= width * 0.02;
	const right = x1 >= width * 0.98;
	const top = y0 <= height * 0.02;
	const bottom = y1 >= height * 0.98;
	if (left && top) return "top-left";
	if (right && top) return "top-right";
	if (left && bottom) return "bottom-left";
	if (right && bottom) return "bottom-right";
	if (left || right) return right ? "right" : "left";
	if (top || bottom) return bottom ? "bottom" : "top";
	return "middle";
};

type FaceGroup = { cx: number; cy: number; w: number; n: number };

export const groupFaces = (
	frames: [number, number, number, number][][],
): FaceGroup[] | null => {
	if (frames.filter((fs) => fs.some((f) => f[2] > FW * 0.22)).length >= frames.length / 2)
		return null;
	const groups: FaceGroup[] = [];
	for (const faces of frames)
		for (const [x, y, w, h] of faces) {
			if (w > FW * 0.22) continue;
			const cx = x + w / 2;
			const cy = y + h / 2;
			const g = groups.find(
				(item) =>
					Math.abs(item.cx - cx) < FW * 0.04 && Math.abs(item.cy - cy) < FH * 0.06,
			);
			if (g) {
				g.n++;
				g.cx += (cx - g.cx) / g.n;
				g.cy += (cy - g.cy) / g.n;
				g.w += (w - g.w) / g.n;
			} else groups.push({ cx, cy, w, n: 1 });
		}
	return groups.filter((g) => g.n >= Math.max(2, frames.length * 0.3));
};

export const faceBox = (group: FaceGroup): Box => {
	const { cx, cy, w: fw } = group;
	const bw = fw * 5.2;
	const bh = (bw * 9) / 16;
	const left = cx - bw / 2 < FW * 0.04 ? 0 : Math.max(0, Math.trunc(cx - bw / 2));
	const top = cy - bh * 0.45 < FH * 0.05 ? 0 : Math.max(0, Math.trunc(cy - bh * 0.45));
	return clean({
		x: left / FW,
		y: top / FH,
		w: Math.min(FW - left, Math.trunc(bw)) / FW,
		h: Math.min(FH - top, Math.trunc(bh)) / FH,
	});
};

const sampleFrames = async (
	tools: Tools,
	paths: string[],
	signal: AbortSignal,
	limit: number,
) => {
	const media = new Media(tools);
	const frames: Uint8Array[] = [];
	const per = Math.max(1, Math.ceil(limit / Math.max(1, paths.length)));
	for (const path of paths) {
		const info = await media.probe(path, signal);
		for (let i = 0; i < (info.duration > 1 ? per : 1); i++) {
			const time = info.duration > 1 ? (info.duration * (i + 1)) / (per + 1) : 0;
			for await (const frame of readFrames(
				tools,
				path,
				FW,
				FH,
				signal,
				time,
				1 / 30,
				30,
				"",
				true,
			)) {
				frames.push(frame);
				break;
			}
			if (frames.length >= limit) return frames;
		}
	}
	return frames;
};

export const findLocal = async (
	tools: Tools,
	paths: string[],
	signal: AbortSignal,
	n = 10,
): Promise<Box | null> => {
	try {
		tools.path("face-detector");
	} catch {
		return null;
	}
	const frames = await sampleFrames(tools, paths, signal, n);
	if (frames.length < 3) return null;
	const faces = await Promise.all(
		frames.map(async (frame) =>
			(await detectFaces(tools, frame, FW, FH, signal))
				.filter((f) => f[2] >= 14)
				.map(
					([x, y, w, h]) =>
						[x, y, Math.max(w, h), Math.max(w, h)] as [number, number, number, number],
				),
		),
	);
	const groups = groupFaces(faces);
	if (!groups?.length) return null;
	const top = groups.sort((a, b) => b.n - a.n || b.w - a.w)[0]!;
	const est = faceBox(top);
	const [l, t, r, b] = snapCameraLines(
		[est.x * FW, est.y * FH, (est.x + est.w) * FW, (est.y + est.h) * FH],
		frames,
	);
	return clean({ x: l / FW, y: t / FH, w: (r - l) / FW, h: (b - t) / FH });
};

export type CameraAnswer = {
	looked: boolean;
	box: [number, number, number, number] | null;
};

export const parseCameraAnswer = (answer: unknown): CameraAnswer => {
	if (!answer || typeof answer !== "object") return { looked: false, box: null };
	const data = answer as Record<string, unknown>;
	if (!data.found) return { looked: true, box: null };
	if (!Array.isArray(data.box_2d) || data.box_2d.length < 4)
		return { looked: false, box: null };
	const values = data.box_2d.slice(0, 4).map(Number);
	if (values.some((v) => !Number.isFinite(v))) return { looked: false, box: null };
	const [y0, x0, y1, x1] = values.map((v) => Math.max(0, Math.min(1000, v)));
	return {
		looked: true,
		box: [(x0! / 1000) * FW, (y0! / 1000) * FH, (x1! / 1000) * FW, (y1! / 1000) * FH],
	};
};

const extractJpeg = async (tools: Tools, paths: string[], signal: AbortSignal) => {
	for (const path of paths) {
		try {
			const info = await new Media(tools).probe(path, signal);
			const chunks: Uint8Array[] = [];
			await run(
				[
					tools.path("ffmpeg"),
					"-v",
					"error",
					"-ss",
					Math.max(0, info.duration / 2).toFixed(2),
					"-i",
					path,
					"-frames:v",
					"1",
					"-vf",
					"scale=1280:720",
					"-q:v",
					"3",
					"-f",
					"image2pipe",
					"-vcodec",
					"mjpeg",
					"pipe:1",
				],
				{ signal, timeout: 30000, onStdoutBytes: (b) => chunks.push(b) },
			);
			const bytes = Buffer.concat(chunks);
			if (bytes[0] === 255 && bytes[1] === 216) return bytes;
		} catch {
			signal.throwIfAborted();
		}
	}
	return new Uint8Array();
};

export const findAI = async (
	tools: Tools,
	paths: string[],
	signal: AbortSignal,
	ai = new AIClient(tools.store),
): Promise<{ box: Box | null; looked: boolean }> => {
	const jpeg = await extractJpeg(tools, paths, signal);
	if (!jpeg.length) return { looked: false, box: null };
	let answer: CameraAnswer;
	try {
		const data = await ai.generate(
			prompt
				.replace("{w}", "1280")
				.replace("{h}", "720")
				.replaceAll("{{", "{")
				.replaceAll("}}", "}"),
			z.object({ found: z.boolean(), box_2d: z.array(z.number()).optional() }),
			"Finding the streamer's cam",
			{
				signal,
				images: [{ data: Buffer.from(jpeg).toString("base64"), mime: "image/jpeg" }],
			},
		);
		answer = parseCameraAnswer(data);
	} catch {
		signal.throwIfAborted();
		return { looked: false, box: null };
	}
	if (!answer.looked || !answer.box) return { looked: answer.looked, box: null };
	let [left, top, right, bottom] = answer.box;
	if (
		right - left < FW * 0.04 ||
		bottom - top < FH * 0.04 ||
		(right - left) * (bottom - top) > FW * FH * 0.6
	)
		return { looked: false, box: null };
	const frames = await sampleFrames(tools, paths, signal, 8);
	const faces = (
		await Promise.all(
			frames.map((frame) =>
				detectFaces(tools, frame, FW, FH, signal).catch(() => {
					signal.throwIfAborted();
					return [] as [number, number, number, number][];
				}),
			),
		)
	).flat();
	if (
		faces.length &&
		!faces.some(
			([x, y, w, h]) =>
				left <= x + w / 2 &&
				x + w / 2 <= right &&
				top <= y + h / 2 &&
				y + h / 2 <= bottom,
		)
	)
		return { looked: false, box: null };
	[left, top, right, bottom] = snapCameraLines([left, top, right, bottom], frames);
	return {
		looked: true,
		box: clean({
			x: left / FW,
			y: top / FH,
			w: (right - left) / FW,
			h: (bottom - top) / FH,
		}),
	};
};

export const findCamera = async (
	tools: Tools,
	paths: string[],
	signal: AbortSignal,
	ai?: AIClient,
	n = 10,
): Promise<Box | null> => {
	if (ai || tools.store.get("ai", null)) {
		const result = await findAI(tools, paths, signal, ai);
		if (result.looked) return result.box;
	}
	return findLocal(tools, paths, signal, n);
};

const pendingCamera = new Map<string, Promise<Box | null>>();

const validBox = (value: unknown): Box | null => {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const item = value as Record<string, unknown>;
	return [item.x, item.y, item.w, item.h].every(
		(v) => typeof v === "number" && Number.isFinite(v),
	) &&
		Number(item.w) > 0 &&
		Number(item.h) > 0
		? (value as Box)
		: null;
};

export class SourceCamera {
	constructor(
		readonly store: Store,
		readonly find: (paths: string[], signal: AbortSignal) => Promise<Box | null>,
	) {}

	async get(jobId: string, source: string, signal: AbortSignal): Promise<Box | null> {
		const job = this.store.job(jobId);
		if (!job) return this.find([source], signal);
		const creator = job.options.creatorId
			? this.store.entity(job.options.creatorId)
			: undefined;
		if (creator?.data.cam_none === true) return null;
		const known = validBox(creator?.data.cam);
		if (known) return known;
		if ("camSrc" in job.checkpoint) return validBox(job.checkpoint.camSrc);
		const key = `${this.store.root}:${job.id}`;
		let task = pendingCamera.get(key);
		if (!task) {
			task = (async () => {
				let found: Box | null;
				try {
					found = await this.find([source], signal);
					signal.throwIfAborted();
				} catch {
					signal.throwIfAborted();
					found = null;
				}
				const current = this.store.job(job.id);
				if (current)
					this.store.patchJob(job.id, {
						checkpoint: { ...current.checkpoint, camSrc: found },
					});
				if (creator && found) {
					const latest = this.store.entity(creator.id);
					if (latest)
						this.store.saveEntity({
							...latest,
							data: { ...latest.data, cam: found, cam_auto: true },
						});
				}
				return found;
			})();
			pendingCamera.set(key, task);
			void task.finally(() => pendingCamera.delete(key)).catch(() => {});
		}
		const found = await task;
		signal.throwIfAborted();
		return found;
	}
}

export class CreatorCamera {
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		readonly execute = run,
		readonly finder = findCamera,
		readonly now = Date.now,
	) {}

	sources(id: string, limit = 6) {
		if (this.store.entity(id)?.kind !== "creator") throw Error("Creator not found");
		const sample = new StyleSample(this.tools);
		const jobs = this.store
			.jobs()
			.filter((j) => j.kind !== "render" && j.options.creatorId === id)
			.sort((a, b) => b.createdAt - a.createdAt);
		return [...new Set(jobs.flatMap((j) => sample.jobSources(j.id)))].slice(0, limit);
	}

	async frame(id: string) {
		const sources = this.sources(id, 3);
		if (!sources.length) throw Error("No video of this streamer yet.");
		const directory = join(
			this.store.root,
			"creator-cache",
			createHash("sha256").update(id).digest("hex"),
		);
		mkdirSync(directory, { recursive: true });
		const path = join(directory, "cam-frame.jpg");
		if (!existsSync(path) || this.now() - statSync(path).mtimeMs > 6 * 3600_000) {
			const temporary = join(directory, `cam-frame-${crypto.randomUUID()}.jpg`);
			try {
				await this.execute(
					[
						this.tools.path("ffmpeg"),
						"-y",
						"-v",
						"error",
						"-protocol_whitelist",
						"file,pipe",
						"-ss",
						"2",
						"-i",
						sources[0]!,
						"-frames:v",
						"1",
						"-vf",
						"scale=1280:720",
						"-q:v",
						"4",
						temporary,
					],
					{ timeout: 60_000 },
				);
				renameSync(temporary, path);
			} finally {
				rmSync(temporary, { force: true });
			}
		}
		if (statSync(path).size > 2_000_000) throw Error("Camera frame too large");
		return { type: "image/jpeg", data: readFileSync(path).toString("base64") };
	}

	async find(id: string) {
		const sources = this.sources(id, 6);
		if (!sources.length)
			throw Error("Clip a video or live stream of this streamer first.");
		return this.finder(this.tools, sources, AbortSignal.timeout(120_000), undefined, 12);
	}
}
