import { join } from "node:path";
import { existsSync, renameSync, rmSync } from "node:fs";
import { run } from "./process";
import type { Tools } from "./tools";
import type { Clip, Word } from "../../shared/model";

export function assText(value: string): string {
	return value
		.replace(/[\x00-\x1f\x7f]/g, " ")
		.replaceAll("\\", "＼")
		.replaceAll("{", "｛")
		.replaceAll("}", "｝");
}
function assTime(seconds: number): string {
	const t = Math.max(0, Math.round(seconds * 100));
	return `${Math.floor(t / 360000)}:${String(Math.floor(t / 6000) % 60).padStart(2, "0")}:${String(Math.floor(t / 100) % 60).padStart(2, "0")}.${String(t % 100).padStart(2, "0")}`;
}
function assColor(color: string): string {
	return `&H00${color.slice(5, 7)}${color.slice(3, 5)}${color.slice(1, 3)}`;
}
export function captionsASS(clip: Clip): string {
	const { style } = clip;
	const event = (start: number, end: number, name: string, text: string) =>
		`Dialogue: 0,${assTime(start)},${assTime(end)},${name},,0,0,0,,${text}`;
	const lines = [
		`[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding`,
		`Style: Caption,${assText(style.font).replaceAll(",", "")},${style.fontSize},${assColor(style.color)},${assColor(style.highlight)},&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,4,2,5,70,70,0,1`,
		`Style: Hook,${assText(style.font).replaceAll(",", "")},76,&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,5,2,8,70,70,230,1`,
		"\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
	];
	if (style.hook && clip.hook)
		lines.push(event(0, clip.end - clip.start, "Hook", assText(clip.hook)));
	const words = (style.captions === false ? [] : clip.words).filter(
		(word) => word.s >= clip.start - 0.05 && word.s < clip.end,
	);
	for (let index = 0; index < words.length; index += 3) {
		const group = words.slice(index, index + 3);
		for (let active = 0; active < group.length; active++) {
			const word = group[active]!;
			const start = Math.max(0, word.s - clip.start);
			const end = Math.min(
				clip.end - clip.start,
				group[active + 1]?.s !== undefined
					? group[active + 1]!.s - clip.start
					: word.e - clip.start + 0.1,
			);
			const text = group
				.map(
					(item, i) =>
						`{\\c${i === active ? assColor(style.highlight) : assColor(style.color)}}${assText(style.preset === "hype" ? item.w.toUpperCase() : item.w)}`,
				)
				.join(" ");
			const motion =
				style.preset === "bounce" ? "\\fscx110\\fscy110\\t(0,90,\\fscx100\\fscy100)" : "";
			lines.push(
				event(
					start,
					Math.max(start + 0.03, end),
					"Caption",
					`{\\pos(540,${Math.round(style.captionY * 19.2)})${motion}}${text}`,
				),
			);
		}
	}
	return lines.join("\n") + "\n";
}
function filterPath(path: string): string {
	return path
		.replaceAll("\\", "\\\\")
		.replaceAll(":", "\\:")
		.replaceAll("'", "'\\''")
		.replaceAll(",", "\\,")
		.replaceAll("[", "\\[")
		.replaceAll("]", "\\]");
}
export function layoutFilter(layout: string): string {
	const fill =
		"scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1";
	if (layout === "crop" || layout === "gameplay") return `[0:v]${fill}[layout]`;
	if (layout === "podcast")
		return "[0:v]split=2[a][b];[a]crop=iw/2:ih:0:0,scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[top];[b]crop=iw/2:ih:iw/2:0,scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[bottom];[top][bottom]vstack=inputs=2,setsar=1[layout]";
	return "[0:v]split=2[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:10[bg];[b]scale=1080:1920:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[layout]";
}
export class Renderer {
	constructor(readonly tools: Tools) {}
	async render(
		source: string,
		clip: Clip,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void,
	): Promise<string> {
		const ass = join(folder, `${clip.id}-${clip.revision}.ass`);
		await Bun.write(ass, captionsASS(clip));
		const output = join(folder, `${clip.id}-${clip.revision}.mp4`);
		const temporary = output + ".partial.mp4";
		const filter =
			layoutFilter(clip.style.layout) +
			`;[layout]ass=filename='${filterPath(ass)}':fontsdir='${filterPath(join(this.tools.store.root, "fonts"))}'[out]`;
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
			"-filter_complex",
			filter,
			"-map",
			"[out]",
			"-map",
			"0:a?",
			"-c:a",
			"aac",
			"-b:a",
			"160k",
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
				await run(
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
					{ signal, onLine: progress },
				);
			} catch (error) {
				signal.throwIfAborted();
				rmSync(temporary, { force: true });
				await run(
					[...common, "-c:v", "libx264", "-preset", "fast", "-crf", "20", temporary],
					{ signal, onLine: progress },
				);
			}
			signal.throwIfAborted();
			if (!existsSync(temporary)) throw new Error("Renderer produced no clip");
			renameSync(temporary, output);
			return output;
		} finally {
			rmSync(temporary, { force: true });
		}
	}
}
export function wordsInRange(words: Word[], start: number, end: number): Word[] {
	return words.filter((word) => word.s >= start - 0.05 && word.s < end);
}
