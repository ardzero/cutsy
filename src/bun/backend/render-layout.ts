import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { roundEven, type Box, type Look } from "../../shared/templates";
import { run } from "./process";
import type { Tools } from "./tools";

const W = 1080;
const H = 1920;
const FPS = 30;
const VALID_LAYOUTS = new Set([
	"blur",
	"zoom",
	"crop",
	"left",
	"right",
	"fit",
	"split",
	"gameplay",
	"podcast",
]);

export const even = (v: number) => Math.max(2, roundEven(v / 2) * 2);

export const geometry = (width: number, height: number, requested: string) => {
	let layout = height >= width && requested !== "crop" ? "crop" : requested;
	if (!VALID_LAYOUTS.has(layout)) layout = "blur";
	const fg =
		layout === "blur" || layout === "fit"
			? Math.min(H, roundEven((W * height) / width / 2) * 2)
			: layout === "zoom"
				? 1000
				: H;
	const top = Math.floor((H - fg) / 2);
	if (["crop", "left", "right", "gameplay"].includes(layout))
		return { layout, fg, hookY: 300, capY: 1380 };
	if (layout === "split") return { layout, fg, hookY: 230, capY: H / 2 };
	return {
		layout,
		fg,
		hookY: Math.max(230, top - 190),
		capY: Math.min(1640, top + fg + 180),
	};
};

export const videoFilter = (layout: string, fg: number, face?: number[] | null) => {
	if (layout === "gameplay" && face) {
		const [fx, fy, fw, fh] = face.map(Math.trunc) as [number, number, number, number];
		if (fw > 8 && fh > 8)
			return `[0:v]fps=${FPS},split=2[base][fc];[base]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1[b];[fc]crop=${fw}:${fh}:${fx}:${fy},scale=380:${Math.max(2, roundEven((380 * fh) / fw))},setsar=1[p];[b][p]overlay=674:26[v0];`;
	}
	const fill = `[0:v]fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
	if (layout === "crop" || (layout === "gameplay" && !face))
		return `${fill},setsar=1[v0];`;
	if (layout === "left") return `${fill}:0:0,setsar=1[v0];`;
	if (layout === "right") return `${fill}:in_w-out_w:0,setsar=1[v0];`;
	if (layout === "fit")
		return `[0:v]fps=${FPS},scale=${W}:${fg},pad=${W}:${H}:0:(oh-ih)/2:black,setsar=1[v0];`;
	if (layout === "split") {
		const half = `scale=${W}:${H / 2}:force_original_aspect_ratio=increase,crop=${W}:${H / 2}`;
		return `[0:v]fps=${FPS},split=2[l][r];[l]crop=iw/2:ih:0:0,${half}[t];[r]crop=iw/2:ih:iw/2:0,${half}[u];[t][u]vstack,setsar=1[v0];`;
	}
	return `[0:v]fps=${FPS},split=2[a][b];[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=6:2,scale=${W}:${H},eq=brightness=-0.14:saturation=1.15[bg];[b]scale=${W}:${fg}:force_original_aspect_ratio=increase,crop=${W}:${fg}[fg];[bg][fg]overlay=0:(H-h)/2,setsar=1[v0];`;
};

export const camPlan = (
	dst: Box | null,
	src: Box | null,
	width: number,
	height: number,
) => {
	if (!dst || !src) return null;
	let bx = dst.x ? even((W * dst.x) / 100) : 0;
	let by = dst.y ? even((H * dst.y) / 100) : 0;
	let bw = Math.min(even((W * dst.w) / 100), W - bx);
	const bh = Math.min(even((H * dst.h) / 100), H - by);
	const stack = bw >= W - 4 && (by <= 4 || by + bh >= H - 4);
	if (stack) {
		bx = 0;
		bw = W;
		by = by <= 4 ? 0 : H - bh;
	}
	const sx = src.x ? even(width * src.x) : 0;
	const sy = src.y ? even(height * src.y) : 0;
	return {
		bx,
		by,
		bw,
		bh,
		sx,
		sy,
		sw: Math.min(even(width * src.w), width - sx),
		sh: Math.min(even(height * src.h), height - sy),
		stack,
		seam: by === 0 ? by + bh : by,
	};
};

export type CamPlan = NonNullable<ReturnType<typeof camPlan>>;

export const camFilter = (
	c: CamPlan,
	layout: string,
	fg: number,
	crop = "",
	frame: { mask?: number; border?: number } = {},
) => {
	const gy = c.by === 0 ? c.bh : 0;
	const gh = c.by === 0 ? H - c.bh : c.by;
	const game = c.stack
		? `[s0]${crop}fps=${FPS},format=yuv420p,scale=${W}:${gh}:force_original_aspect_ratio=increase,crop=${W}:${gh},pad=${W}:${H}:0:${gy}:black,setsar=1[vg];`
		: videoFilter(layout, fg).replace("[0:v]", `[s0]${crop}`).replace("[v0];", "[vg];");
	return (
		"[0:v]split=2[s0][s1];" +
		game +
		`[s1]fps=${FPS},format=yuv420p,crop=${c.sw}:${c.sh}:${c.sx}:${c.sy},scale=${c.bw}:${c.bh}:force_original_aspect_ratio=increase,crop=${c.bw}:${c.bh},setsar=1` +
		(frame.mask !== undefined
			? `,format=rgba[cr];[${frame.mask}:v]format=gray,scale=${c.bw}:${c.bh}[cmk];[cr][cmk]alphamerge[cm];`
			: "[cm];") +
		(frame.border !== undefined
			? `[vg][cm]overlay=${c.bx}:${c.by}:shortest=1[vc];[vc][${frame.border}:v]overlay=${c.bx}:${c.by}:shortest=1[v0];`
			: `[vg][cm]overlay=${c.bx}:${c.by}:shortest=1[v0];`)
	);
};

export const neededHeight = (
	look: Look,
	camSource: Box | null = null,
	aspect = 16 / 9,
) => {
	const gs = look.game_src || { x: 0, y: 0, w: 1, h: 1 };
	const cam = camPlan(
		look.cam,
		camSource || { x: 0, y: 0, w: 0.22, h: 0.22 },
		1920,
		1080,
	);
	const want = (rw: number, rh: number, dw: number, dh: number) =>
		Math.max(dw / (rw * aspect), dh / rh) / 1.4;
	let dw = 1080;
	let dh = (1080 * gs.h) / (gs.w * aspect);
	if (cam?.stack) dh = 1920 - cam.bh;
	else if (["crop", "left", "right", "gameplay", "podcast"].includes(look.layout))
		dh = 1920;
	else if (look.layout === "zoom") dh = 1000;
	else if (look.layout === "split") {
		dw = 2160;
		dh = 960;
	}
	let need = want(gs.w, gs.h, dw, dh);
	if (cam) {
		const box = camSource || { w: 0.22, h: 0.22 };
		need = Math.max(need, want(box.w, box.h, cam.bw, cam.bh));
	}
	return [1080, 1440, 2160].find((q) => q >= need) || 2160;
};

export type Logo = { path: string; pos?: string; size?: string };

export const logoFilter = (logo: Logo, index: number) => {
	const ext = logo.path.split(".").at(-1)?.toLowerCase();
	const args =
		ext === "gif"
			? ["-ignore_loop", "0"]
			: ["mp4", "mov", "webm"].includes(ext || "")
				? ["-stream_loop", "-1"]
				: ["-loop", "1"];
	if (logo.pos === "full")
		return {
			args: [...args, "-i", logo.path],
			filter: `[${index}:v]scale=1080:1920,format=rgba[lg]`,
			at: "0:0",
		};
	const sizes: Record<string, [number, number]> = {
		s: [220, 70],
		m: [320, 100],
		l: [420, 130],
	};
	const box = sizes[logo.size || "m"] ?? sizes.m!;
	const positions: Record<string, string> = {
		tl: "44:56",
		tc: "(W-w)/2:56",
		tr: "W-w-44:56",
		bl: "44:H-h-300",
		bc: "(W-w)/2:H-h-300",
		br: "W-w-44:H-h-300",
	};
	return {
		args: [...args, "-i", logo.path],
		filter: `[${index}:v]scale=w=${box[0]}:h=${box[1]}:force_original_aspect_ratio=decrease,format=rgba[lg]`,
		at: positions[logo.pos || "tl"] || positions.tl!,
	};
};

// Analytic signed-distance AA at 1x resolution (9x faster and smaller than 3x supersampling).
const roundRectCoverage = (
	x: number,
	y: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	radius: number,
) => {
	const cx = Math.max(x0 + radius, Math.min(x1 - radius, x));
	const cy = Math.max(y0 + radius, Math.min(y1 - radius, y));
	const dx = x - cx;
	const dy = y - cy;
	const dist =
		radius > 0 ? Math.hypot(dx, dy) - radius : Math.max(Math.abs(dx), Math.abs(dy));
	return Math.max(0, Math.min(1, 0.5 - dist));
};

export const camFrame = async (
	tools: Tools,
	cam: CamPlan,
	style: Look["cam_style"],
	folder: string,
	name: string,
	signal?: AbortSignal,
) => {
	const out: { mask?: string; border?: string } = {};
	if (!style.r && !style.bw) return out;
	const w = cam.bw;
	const h = cam.bh;
	const r = Math.trunc((Math.min(w, h) * Math.min(style.r, 50)) / 100);
	const rgb = style.bc.match(/../g)!.map((v) => parseInt(v, 16));
	const bw = style.bw;

	const render = async (kind: "mask" | "border") => {
		const bytes = Buffer.alloc(w * h * 4);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const offset = (y * w + x) * 4;
				const outer = roundRectCoverage(x, y, 0, 0, w - 1, h - 1, r);
				const cov =
					kind === "border"
						? Math.max(
								0,
								outer -
									roundRectCoverage(
										x,
										y,
										bw,
										bw,
										w - 1 - bw,
										h - 1 - bw,
										Math.max(0, r - bw),
									),
							)
						: outer;
				const alpha = Math.round(cov * 255);
				if (kind === "mask") {
					bytes[offset] = bytes[offset + 1] = bytes[offset + 2] = alpha;
					bytes[offset + 3] = 255;
				} else {
					bytes[offset] = rgb[0]!;
					bytes[offset + 1] = rgb[1]!;
					bytes[offset + 2] = rgb[2]!;
					bytes[offset + 3] = alpha;
				}
			}
		const raw = join(folder, `${name}.${kind}.rgba`);
		const png = join(folder, `${name}.cam${kind}.png`);
		await Bun.write(raw, bytes);
		try {
			await run(
				[
					tools.path("ffmpeg"),
					"-y",
					"-v",
					"error",
					"-f",
					"rawvideo",
					"-pixel_format",
					"rgba",
					"-video_size",
					`${w}x${h}`,
					"-i",
					raw,
					"-frames:v",
					"1",
					png,
				],
				{ signal, timeout: 60000 },
			);
		} finally {
			rmSync(raw, { force: true });
		}
		return png;
	};
	if (r) out.mask = await render("mask");
	if (bw) out.border = await render("border");
	return out;
};

export const emojiFile = (ch: string, folder: string) => {
	const name = `${Array.from(ch)
		.filter((c) => c !== "\ufe0f" && c !== "\u200d")
		.map((c) => c.codePointAt(0)!.toString(16))
		.join("-")}.png`;
	const path = join(folder, name);
	return existsSync(path) ? path : null;
};

export const emojiPNG = async (
	tools: Tools,
	ch: string,
	path: string,
	px: number,
	folder: string,
	signal?: AbortSignal,
) => {
	const source = emojiFile(ch, folder);
	if (!source) return false;
	try {
		await run(
			[
				tools.path("ffmpeg"),
				"-y",
				"-v",
				"error",
				"-i",
				source,
				"-vf",
				`format=rgba,scale=${px}:${px}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${px}:${px}:(ow-iw)/2:(oh-ih)/2:color=black@0,format=rgba`,
				"-frames:v",
				"1",
				path,
			],
			{ signal, timeout: 60000 },
		);
		return true;
	} catch {
		signal?.throwIfAborted();
		return false;
	}
};
