import { join } from "node:path";
import { existsSync, renameSync, rmSync } from "node:fs";
import { cleanLook, legacyLook } from "../../shared/templates";
import { buildASS } from "./render-ass";
import {
	camFilter,
	camFrame,
	camPlan,
	emojiFile,
	emojiPNG,
	even,
	geometry,
	logoFilter,
	videoFilter,
	type Logo,
} from "./render-layout";
import { Media } from "./media";
import { SourceCamera, findCamera } from "./camera";
import { capPlaces, graph as splitGraph, planSplit } from "./split";
import { run } from "./process";
import type { Tools } from "./tools";
import { argv } from "./util";
import type { Clip, Word } from "../../shared/model";

const filterPath = (path: string) =>
	path
		.replaceAll("\\", "/")
		.replaceAll(":", "\\:")
		.replaceAll("'", "'\\''")
		.replaceAll(",", "\\,")
		.replaceAll("[", "\\[")
		.replaceAll("]", "\\]");
const HW_ENCODERS: Record<string, string[][]> = {
	darwin: [argv("-c:v h264_videotoolbox -allow_sw 0 -b:v 8M")],
	win32: [
		argv("-c:v h264_nvenc -preset p4 -cq 21 -b:v 0"),
		argv("-c:v h264_amf -quality balanced -rc cqp -qp_i 21 -qp_p 21"),
		argv("-c:v h264_qsv -preset veryfast -global_quality 21"),
	],
};
const SW_ENCODER = argv("-c:v libx264 -preset veryfast -crf 21");
let cachedHwEncoder: string[] | null | undefined;
let hwFailures = 0;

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
			const detected = await findCamera(this.tools, [source], signal);
			if (detected)
				face = [
					Math.round(detected.x * sourceInfo.width),
					Math.round(detected.y * sourceInfo.height),
					Math.round(detected.w * sourceInfo.width),
					Math.round(detected.h * sourceInfo.height),
				];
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
			...argv("-color_primaries bt709 -color_trc bt709 -colorspace bt709"),
			...argv("-c:a aac -b:a 160k -af loudnorm=I=-14:TP=-1.5:LRA=11 -ar 48000"),
			...argv("-pix_fmt yuv420p -movflags +faststart -progress pipe:1"),
		];
		const progress = (line: string) => {
			const m = line.match(/^out_time_us=(\d+)/);
			if (m)
				onProgress(
					Math.min(99, (Number(m[1]) / 1000000 / (clip.end - clip.start)) * 100),
				);
		};
		try {
			const candidates =
				this.runner === run && cachedHwEncoder !== undefined
					? cachedHwEncoder
						? [cachedHwEncoder]
						: []
					: (HW_ENCODERS[process.platform] ?? []);
			const encode = (encoder: string[]) =>
				this.runner([...common, ...encoder, temporary], {
					signal,
					onLine: progress,
					timeout: 600000,
				});
			let encoded = false;
			for (const hw of candidates) {
				try {
					await encode(hw);
					if (this.runner === run) {
						cachedHwEncoder = hw;
						hwFailures = 0;
					}
					encoded = true;
					break;
				} catch {
					signal.throwIfAborted();
					rmSync(temporary, { force: true });
				}
			}
			if (!encoded) {
				await encode(SW_ENCODER);
				if (this.runner === run && candidates.length && ++hwFailures >= 2)
					cachedHwEncoder ??= null;
			}
			signal.throwIfAborted();
			if (!existsSync(temporary)) throw new Error("Renderer produced no clip");
			await this.runner(
				[
					this.tools.path("ffmpeg"),
					...argv("-y -v error -ss"),
					Math.min(1.2, (clip.end - clip.start) / 2).toFixed(2),
					"-i",
					temporary,
					...argv("-frames:v 1 -q:v 3"),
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
export const wordsInRange = (words: Word[], start: number, end: number): Word[] =>
	sourceWordsInRange(words, start, end).map((word) => ({
		...word,
		e: Math.min(word.e, end),
	}));
