import { SourceCamera } from "./source-camera";
import { join } from "node:path";
import { existsSync, renameSync, rmSync } from "node:fs";
import { cleanLook, legacyLook } from "../../shared/templates";
import { buildASS, cleanASS } from "./render-ass";
import {
	geometry,
	videoFilter,
	camPlan,
	camFilter,
	even,
	logoFilter,
	type Logo,
} from "./render-layout";
import { camFrame, emojiFile, emojiPNG } from "./render-images";
import { Media } from "./media";
import { planSplit } from "./split-plan";
import { findCamera, findAI } from "./camera-ai";
import { detectCamera } from "./camera-borders";
import { graph as splitGraph, capPlaces } from "./split";
import { run } from "./process";
import type { Tools } from "./tools";
import type { Clip, Word } from "../../shared/model";

export const assText = cleanASS;
export const captionsASS = (clip: Clip, folder = "assets/fonts"): string => {
	const look = clip.style.look || legacyLook(clip.style.preset, clip.style.layout);
	const geo = geometry(1920, 1080, look.layout);
	return buildASS(
		{
			words: clip.style.captions ? wordsInRange(clip.words, clip.start, clip.end) : [],
			start: clip.start,
			end: clip.end,
			hook: clip.hook,
			cap: look.cap,
			heading: { ...look.hook, show: look.hook.show && clip.style.hook },
			hookY: look.hook.y === null ? geo.hookY : Math.trunc((1920 * look.hook.y) / 100),
			capY: look.cap.y === null ? geo.capY : Math.trunc((1920 * look.cap.y) / 100),
			highlight: clip.highlight_words,
			script: clip.script,
		},
		folder,
	);
};
function filterPath(path: string): string {
	return path
		.replaceAll("\\", "\\\\")
		.replaceAll(":", "\\:")
		.replaceAll("'", "'\\''")
		.replaceAll(",", "\\,")
		.replaceAll("[", "\\[")
		.replaceAll("]", "\\]");
}
export const layoutFilter = (layout: string): string => {
	const geo = geometry(1920, 1080, layout);
	return videoFilter(geo.layout, geo.fg).replace("[v0];", "[layout]");
};
export class Renderer {
	constructor(
		readonly tools: Tools,
		readonly runner: typeof run = run,
	) {}
	async render(
		source: string,
		clip: Clip,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void,
		extras: {
			cam?: import("../../shared/templates").Box;
			note?: string;
			logo?: Logo;
		} = {},
	): Promise<string> {
		signal.throwIfAborted();
		if (
			!Number.isFinite(clip.start) ||
			!Number.isFinite(clip.end) ||
			clip.start < 0 ||
			clip.end <= clip.start
		)
			throw new Error("Invalid clip range");
		const ass = join(folder, `${clip.id}-${clip.revision}.ass`);
		const fonts = join(this.tools.store.root, "fonts");
		const look = cleanLook(
			clip.style.look || legacyLook(clip.style.preset, clip.style.layout),
		);
		const sourceInfo = await new Media(this.tools, this.runner).probe(
			source,
			signal,
			false,
		);
		const gs = look.game_src;
		const sx = gs?.x ? even(sourceInfo.width * gs.x) : 0,
			sy = gs?.y ? even(sourceInfo.height * gs.y) : 0;
		const sw = gs
			? Math.min(even(sourceInfo.width * gs.w), sourceInfo.width - sx)
			: sourceInfo.width;
		const sh = gs
			? Math.min(even(sourceInfo.height * gs.h), sourceInfo.height - sy)
			: sourceInfo.height;
		const crop = gs ? `crop=${sw}:${sh}:${sx}:${sy},` : "";
		const split =
			look.layout === "podcast"
				? await planSplit(this.tools, source, clip.start, clip.end, sw, sh, signal, crop)
				: null;
		const geo = geometry(sw, sh, look.layout === "podcast" ? "blur" : look.layout);
		const cam = camPlan(
			look.cam,
			look.cam_src ||
				extras.cam ||
				(look.cam
					? await new SourceCamera(this.tools.store, (paths, signal) =>
							findCamera(this.tools, paths, signal),
						).get(clip.jobId, source, signal)
					: null),
			sourceInfo.width,
			sourceInfo.height,
		);
		let face =
			geo.layout === "gameplay" && !cam && !gs ? clip.facecam || clip.style.cam : null;
		if (geo.layout === "gameplay" && !cam && !gs && !face) {
			const detected = await detectCamera(
				this.tools,
				source,
				signal,
				this.tools.store.get("ai", null)
					? async (path) => {
							const answer = await findAI(this.tools, [path], signal);
							return { looked: answer.looked, box: answer.box };
						}
					: undefined,
			);
			if (detected) face = [detected.x, detected.y, detected.w, detected.h];
		}
		let hookY = cam?.stack ? (cam.by === 0 ? 1540 : 300) : geo.hookY;
		if (geo.layout === "gameplay" && face && face[2] > 8)
			hookY = 26 + Math.round((380 * face[3]) / face[2]) + 32;
		let capY = cam?.stack ? cam.seam : geo.capY;
		if (look.hook.y !== null) hookY = Math.trunc((1920 * look.hook.y) / 100);
		if (look.cap.y !== null) capY = Math.trunc((1920 * look.cap.y) / 100);
		const info = { emoji: [] as { ch: string; x: number; y: number; size: number }[] };
		const emojiFolder = join(this.tools.store.root, "emoji");
		await Bun.write(
			ass,
			buildASS(
				{
					words: clip.style.captions
						? wordsInRange(clip.words, clip.start, clip.end)
						: [],
					start: clip.start,
					end: clip.end,
					hook: clip.hook,
					cap: look.cap,
					heading: { ...look.hook, show: look.hook.show && clip.style.hook },
					hookY,
					capY,
					highlight: clip.highlight_words,
					script: clip.script,
					note: extras.note,
					places: split && look.cap.y === null ? capPlaces(split) : undefined,
					info,
					emojiAvailable: clip.style.emoji && Boolean(emojiFile("😭", emojiFolder)),
				},
				fonts,
			),
		);
		const output = join(folder, `${clip.id}-${clip.revision}.mp4`);
		const temporary = output + ".partial.mp4";
		const cover = output.replace(/\.mp4$/, ".jpg");
		const temporaryCover = cover + ".partial.jpg";
		const more: string[] = [];
		let inputIndex = 1;
		const frame: { mask?: number; border?: number } = {};
		if (cam) {
			for (const [kind, path] of Object.entries(
				await camFrame(
					this.tools,
					cam,
					look.cam_style,
					folder,
					`${clip.id}-${clip.revision}`,
					signal,
				),
			)) {
				more.push("-loop", "1", "-i", path);
				frame[kind as "mask" | "border"] = inputIndex++;
			}
		}
		let filter =
			(split
				? splitGraph(split, crop)
				: cam
					? camFilter(cam, geo.layout, geo.fg, crop, frame)
					: videoFilter(geo.layout, geo.fg, face).replace("[0:v]", "[0:v]" + crop)
			).replace("[v0];", "[layout]") +
			`;[layout]ass=filename='${filterPath(ass)}':fontsdir='${filterPath(join(this.tools.store.root, "fonts"))}'[out]`;
		if (sourceInfo.hdr)
			filter = filter.replaceAll(
				"[0:v]",
				"[0:v]zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,",
			);
		let last = "out";
		if (extras.logo && existsSync(extras.logo.path)) {
			const logo = logoFilter(extras.logo, inputIndex++);
			more.push(...logo.args);
			filter += `;${logo.filter};[${last}][lg]overlay=${logo.at}:shortest=1[vl]`;
			last = "vl";
		}
		for (const [i, e] of info.emoji.entries()) {
			const png = join(folder, `${clip.id}-${clip.revision}.e${i}.png`);
			if (await emojiPNG(this.tools, e.ch, png, e.size, emojiFolder, signal)) {
				more.push("-loop", "1", "-i", png);
				filter += `;[${inputIndex++}:v]format=rgba,fade=t=in:st=0:d=0.16:alpha=1[e${i}];[${last}][e${i}]overlay=${e.x}:${e.y}:shortest=1[ve${i}]`;
				last = `ve${i}`;
			}
		}
		const common = [
			this.tools.path("ffmpeg"),
			"-hide_banner",
			"-y",
			"-ss",
			String(clip.start),
			"-i",
			source,
			"-t",
			String(clip.end - clip.start),
			...more,
			"-metadata",
			`title=${clip.title}`,
			"-metadata",
			`description=${clip.description}`,
			"-metadata",
			`comment=${clip.description}`,
			"-filter_complex",
			filter,
			"-map",
			`[${last}]`,
			"-map",
			"0:a?",
			"-color_primaries",
			"bt709",
			"-color_trc",
			"bt709",
			"-colorspace",
			"bt709",
			"-c:a",
			"aac",
			"-b:a",
			"160k",
			"-af",
			"loudnorm=I=-14:TP=-1.5:LRA=11",
			"-ar",
			"48000",
			"-pix_fmt",
			"yuv420p",
			"-movflags",
			"+faststart",
			"-progress",
			"pipe:1",
		];
		const progress = (line: string) => {
			const m = line.match(/^out_time_us=(\d+)/);
			if (m)
				onProgress(
					Math.min(99, (Number(m[1]) / 1000000 / (clip.end - clip.start)) * 100),
				);
		};
		try {
			try {
				await this.runner(
					[
						...common,
						"-c:v",
						"h264_videotoolbox",
						"-allow_sw",
						"0",
						"-b:v",
						"8M",
						temporary,
					],
					{ signal, onLine: progress, timeout: 600000 },
				);
			} catch (error) {
				signal.throwIfAborted();
				rmSync(temporary, { force: true });
				await this.runner(
					[...common, "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", temporary],
					{ signal, onLine: progress, timeout: 600000 },
				);
			}
			signal.throwIfAborted();
			if (!existsSync(temporary)) throw new Error("Renderer produced no clip");
			await this.runner(
				[
					this.tools.path("ffmpeg"),
					"-y",
					"-v",
					"error",
					"-ss",
					Math.min(1.2, (clip.end - clip.start) / 2).toFixed(2),
					"-i",
					temporary,
					"-frames:v",
					"1",
					"-q:v",
					"3",
					temporaryCover,
				],
				{ signal, timeout: 60000 },
			);
			signal.throwIfAborted();
			if (!existsSync(temporaryCover)) throw new Error("Renderer produced no cover");
			renameSync(temporaryCover, cover);
			renameSync(temporary, output);
			return output;
		} finally {
			rmSync(temporaryCover, { force: true });
			rmSync(temporary, { force: true });
		}
	}
}
// Keep source timing for later edits. Only the rendered subtitles stop at the trim.
export const sourceWordsInRange = (words: Word[], start: number, end: number) =>
	words.filter((word) => word.s >= start - 0.05 && word.s < end - 0.05);
export function wordsInRange(words: Word[], start: number, end: number): Word[] {
	return sourceWordsInRange(words, start, end).map((word) => ({
		...word,
		e: Math.min(word.e, end),
	}));
}
