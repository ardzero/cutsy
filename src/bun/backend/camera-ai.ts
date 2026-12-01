import { z } from "zod";
import { snapCameraLines } from "./vision";
import prompt from "../../../assets/camera-prompt.json";
import { AIClient } from "./ai";
import { Media } from "./media";
import { run } from "./process";
import { detectFaces, readFrames } from "./face-detector";
import { clean, findLocal } from "./facecam";
import type { Tools } from "./tools";
import type { Box } from "../../shared/templates";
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
		box: [
			(x0! / 1000) * 1280,
			(y0! / 1000) * 720,
			(x1! / 1000) * 1280,
			(y1! / 1000) * 720,
		],
	};
};
export const picture = async (
	tools: Tools,
	paths: string[],
	signal: AbortSignal,
): Promise<Uint8Array> => {
	for (const path of paths) {
		try {
			const info = await new Media(tools).probe(path, signal),
				chunks: Uint8Array[] = [];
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
	if (process.env.CUTSY_VERIFY_LIVE_AI === "gemini") return { looked: false, box: null };
	const jpeg = await picture(tools, paths, signal);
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
		right - left < 1280 * 0.04 ||
		bottom - top < 720 * 0.04 ||
		(right - left) * (bottom - top) > 1280 * 720 * 0.6
	)
		return { looked: false, box: null };
	const frames: Uint8Array[] = [],
		faces: [number, number, number, number][] = [];
	const per = Math.max(1, Math.ceil(8 / Math.max(1, paths.length)));
	for (const path of paths) {
		const info = await new Media(tools).probe(path, signal);
		for (let i = 0; i < per; i++) {
			const time = info.duration > 1 ? (info.duration * (i + 1)) / (per + 1) : 0;
			for await (const frame of readFrames(
				tools,
				path,
				1280,
				720,
				signal,
				time,
				1 / 30,
				30,
				"",
				true,
			)) {
				frames.push(frame);
				try {
					faces.push(...(await detectFaces(tools, frame, 1280, 720, signal)));
				} catch {
					signal.throwIfAborted();
				}
				break;
			}
			if (frames.length >= 8) break;
		}
		if (frames.length >= 8) break;
	}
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
			x: left / 1280,
			y: top / 720,
			w: (right - left) / 1280,
			h: (bottom - top) / 720,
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
