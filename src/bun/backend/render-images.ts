import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { run } from "./process";
import type { Tools } from "./tools";
import type { CamPlan } from "./render-layout";
import type { Look } from "../../shared/templates";

// Draw at the reference's 3x resolution and use libswscale Lanczos to downsample.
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
	const w = cam.bw,
		h = cam.bh,
		k = 3,
		r = Math.trunc((Math.min(w, h) * Math.min(style.r, 50)) / 100);
	const inside = (
		x: number,
		y: number,
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		radius: number,
	) => {
		if (x < x0 || x > x1 || y < y0 || y > y1) return false;
		const cx = Math.max(x0 + radius, Math.min(x1 - radius, x)),
			cy = Math.max(y0 + radius, Math.min(y1 - radius, y));
		return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
	};
	const render = async (kind: "mask" | "border") => {
		const bytes = Buffer.alloc(w * h * k * k * 4),
			rgb = style.bc.match(/../g)!.map((v) => parseInt(v, 16)),
			bw = style.bw * k;
		for (let y = 0; y < h * k; y++)
			for (let x = 0; x < w * k; x++) {
				const offset = (y * w * k + x) * 4;
				let on = inside(x, y, 0, 0, w * k - 1, h * k - 1, r * k);
				if (kind === "border")
					on =
						on &&
						!inside(
							x,
							y,
							bw,
							bw,
							w * k - 1 - bw,
							h * k - 1 - bw,
							Math.max(0, r * k - bw),
						);
				if (kind === "mask") {
					bytes[offset] = bytes[offset + 1] = bytes[offset + 2] = on ? 255 : 0;
					bytes[offset + 3] = 255;
				} else {
					bytes[offset] = rgb[0]!;
					bytes[offset + 1] = rgb[1]!;
					bytes[offset + 2] = rgb[2]!;
					bytes[offset + 3] = on ? 255 : 0;
				}
			}
		const raw = join(folder, `${name}.${kind}.rgba`),
			png = join(folder, `${name}.cam${kind}.png`);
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
					`${w * k}x${h * k}`,
					"-i",
					raw,
					"-vf",
					`scale=${w}:${h}:flags=lanczos`,
					"-frames:v",
					"1",
					png,
				],
				{ signal, timeout: 60000 },
			);
		} finally {
			const { rmSync } = await import("node:fs");
			rmSync(raw, { force: true });
		}
		return png;
	};
	if (r) out.mask = await render("mask");
	if (style.bw) out.border = await render("border");
	return out;
};
export const emojiFile = (ch: string, folder: string) => {
	const name =
		Array.from(ch)
			.filter((c) => c !== "\ufe0f" && c !== "\u200d")
			.map((c) => c.codePointAt(0)!.toString(16))
			.join("-") + ".png";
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
		const header = readFileSync(source),
			width = header.readUInt32BE(16),
			height = header.readUInt32BE(20),
			chunks: Uint8Array[] = [];
		await run(
			[
				tools.path("ffmpeg"),
				"-v",
				"error",
				"-i",
				source,
				"-f",
				"rawvideo",
				"-pix_fmt",
				"rgba",
				"pipe:1",
			],
			{ signal, timeout: 60000, onStdoutBytes: (bytes) => chunks.push(bytes.slice()) },
		);
		const pixels = Buffer.concat(chunks);
		let x0 = width,
			y0 = height,
			x1 = -1,
			y1 = -1;
		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++)
				if (pixels[(y * width + x) * 4 + 3]) {
					x0 = Math.min(x0, x);
					y0 = Math.min(y0, y);
					x1 = Math.max(x1, x);
					y1 = Math.max(y1, y);
				}
		const cw = x1 >= x0 ? x1 - x0 + 1 : width,
			ch = y1 >= y0 ? y1 - y0 + 1 : height,
			side = Math.max(cw, ch);
		const crop = x1 >= x0 ? `crop=${cw}:${ch}:${x0}:${y0},` : "";

		await run(
			[
				tools.path("ffmpeg"),
				"-y",
				"-v",
				"error",
				"-i",
				source,
				"-vf",
				`format=rgba,${crop}pad=${side}:${side}:(ow-iw)/2:(oh-ih)/2:color=black@0,scale=${px}:${px}:flags=lanczos,format=rgba`,
				"-frames:v",
				"1",
				path,
			],
			{ signal, timeout: 60000 },
		);
		return true;
	} catch (error) {
		signal?.throwIfAborted();
		return false;
	}
};
