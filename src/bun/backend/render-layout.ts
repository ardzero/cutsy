import { roundEven, type Box } from "../../shared/templates";
const W = 1080,
	H = 1920,
	FPS = 30;
export const geometry = (width: number, height: number, requested: string) => {
	let layout = height >= width && requested !== "crop" ? "crop" : requested;
	if (
		![
			"blur",
			"zoom",
			"crop",
			"left",
			"right",
			"fit",
			"split",
			"gameplay",
			"podcast",
		].includes(layout)
	)
		layout = "blur";
	const fg = ["blur", "fit"].includes(layout)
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
export const videoFilter = (
	layout: string,
	fg: number,
	face?: number[] | null,
): string => {
	if (layout === "gameplay" && face) {
		const [fx, fy, fw, fh] = face.map(Math.trunc) as [number, number, number, number];
		if (fw > 8 && fh > 8)
			return `[0:v]fps=${FPS},split=2[base][fc];[base]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1[b];[fc]crop=${fw}:${fh}:${fx}:${fy},scale=380:${Math.max(2, roundEven((380 * fh) / fw))},setsar=1[p];[b][p]overlay=674:26[v0];`;
	}
	const fill = `[0:v]fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
	if (layout === "crop" || (layout === "gameplay" && !face))
		return fill + ",setsar=1[v0];";
	if (layout === "left") return fill + ":0:0,setsar=1[v0];";
	if (layout === "right") return fill + ":in_w-out_w:0,setsar=1[v0];";
	if (layout === "fit")
		return `[0:v]fps=${FPS},scale=${W}:${fg},pad=${W}:${H}:0:(oh-ih)/2:black,setsar=1[v0];`;
	if (layout === "split") {
		const half = `scale=${W}:${H / 2}:force_original_aspect_ratio=increase,crop=${W}:${H / 2}`;
		return `[0:v]fps=${FPS},split=2[l][r];[l]crop=iw/2:ih:0:0,${half}[t];[r]crop=iw/2:ih:iw/2:0,${half}[u];[t][u]vstack,setsar=1[v0];`;
	}
	return `[0:v]fps=${FPS},split=2[a][b];[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=6:2,scale=${W}:${H},eq=brightness=-0.14:saturation=1.15[bg];[b]scale=${W}:${fg}:force_original_aspect_ratio=increase,crop=${W}:${fg}[fg];[bg][fg]overlay=0:(H-h)/2,setsar=1[v0];`;
};
export const even = (v: number) => Math.max(2, roundEven(v / 2) * 2);
export const camPlan = (
	dst: Box | null,
	src: Box | null,
	width: number,
	height: number,
) => {
	if (!dst || !src) return null;
	let bx = dst.x ? even((W * dst.x) / 100) : 0,
		by = dst.y ? even((H * dst.y) / 100) : 0;
	let bw = Math.min(even((W * dst.w) / 100), W - bx),
		bh = Math.min(even((H * dst.h) / 100), H - by);
	const stack = bw >= W - 4 && (by <= 4 || by + bh >= H - 4);
	if (stack) {
		bx = 0;
		bw = W;
		by = by <= 4 ? 0 : H - bh;
	}
	const sx = src.x ? even(width * src.x) : 0,
		sy = src.y ? even(height * src.y) : 0;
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
	const gy = c.by === 0 ? c.bh : 0,
		gh = c.by === 0 ? H - c.bh : c.by;
	const game = c.stack
		? `[s0]${crop}fps=${FPS},format=yuv420p,scale=${W}:${gh}:force_original_aspect_ratio=increase,crop=${W}:${gh},pad=${W}:${H}:0:${gy}:black,setsar=1[vg];`
		: videoFilter(layout, fg)
				.replace("[0:v]", "[s0]" + crop)
				.replace("[v0];", "[vg];");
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
	look: import("../../shared/templates").Look,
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
	let dw = 1080,
		dh = (1080 * gs.h) / (gs.w * aspect);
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
	const box = (
		{ s: [220, 70], m: [320, 100], l: [420, 130] } as Record<string, number[]>
	)[logo.size || "m"] || [320, 100];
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
		at: positions[logo.pos || "tl"] || positions.tl,
	};
};
