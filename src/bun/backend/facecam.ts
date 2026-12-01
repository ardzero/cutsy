import { Media } from "./media";
import { readFrames, detectFaces } from "./face-detector";
import type { Tools } from "./tools";
import type { Box } from "../../shared/templates";
const FW = 1280,
	FH = 720;
export const clean = (box: Box): Box => {
	const clamp = (v: number) => Math.max(0, Math.min(1, v));
	const x = clamp(box.x),
		y = clamp(box.y);
	const round = (v: number) => Math.round(v * 10000) / 10000;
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
): string => {
	const left = x0 <= width * 0.02,
		right = x1 >= width * 0.98,
		top = y0 <= height * 0.02,
		bottom = y1 >= height * 0.98;
	if (left && top) return "top-left";
	if (right && top) return "top-right";
	if (left && bottom) return "bottom-left";
	if (right && bottom) return "bottom-right";
	if (left || right) return right ? "right" : "left";
	if (top || bottom) return bottom ? "bottom" : "top";
	return "middle";
};
export const overlap = (
	a: { x: number; y: number; x1: number; y1: number },
	box: Box,
): number => {
	const x0 = box.x * 320,
		y0 = box.y * 180,
		x1 = (box.x + box.w) * 320,
		y1 = (box.y + box.h) * 180;
	const intersection =
		Math.max(0, Math.min(a.x1, x1) - Math.max(a.x, x0)) *
		Math.max(0, Math.min(a.y1, y1) - Math.max(a.y, y0));
	const union = (a.x1 - a.x) * (a.y1 - a.y) + (x1 - x0) * (y1 - y0) - intersection;
	return union > 0 ? intersection / union : 0;
};
type FaceGroup = { cx: number; cy: number; w: number; n: number; alive: number };
export const groupFaces = (
	frames: [number, number, number, number][][],
): FaceGroup[] | null => {
	if (frames.filter((fs) => fs.some((f) => f[2] > FW * 0.22)).length >= frames.length / 2)
		return null;
	const groups: FaceGroup[] = [];
	for (const faces of frames)
		for (const [x, y, w, h] of faces) {
			if (w > FW * 0.22) continue;
			const cx = x + w / 2,
				cy = y + h / 2,
				g = groups.find(
					(g) => Math.abs(g.cx - cx) < FW * 0.04 && Math.abs(g.cy - cy) < FH * 0.06,
				);
			if (g) {
				g.n++;
				g.cx += (cx - g.cx) / g.n;
				g.cy += (cy - g.cy) / g.n;
				g.w += (w - g.w) / g.n;
			} else groups.push({ cx, cy, w, n: 1, alive: 0 });
		}
	return groups.filter((g) => g.n >= Math.max(2, frames.length * 0.3));
};
// Returns a face-size camera estimate. Border scoring is applied separately when available.
export const faceBox = (group: FaceGroup): Box => {
	const { cx, cy, w: fw } = group,
		bw = fw * 5.2,
		bh = (bw * 9) / 16;
	const left = cx - bw / 2 < FW * 0.04 ? 0 : Math.max(0, Math.trunc(cx - bw / 2)),
		top = cy - bh * 0.45 < FH * 0.05 ? 0 : Math.max(0, Math.trunc(cy - bh * 0.45));
	return clean({
		x: left / FW,
		y: top / FH,
		w: Math.min(FW - left, Math.trunc(bw)) / FW,
		h: Math.min(FH - top, Math.trunc(bh)) / FH,
	});
};

export const byBorders = async (
	tools: Tools,
	paths: string[],
	signal: AbortSignal,
): Promise<Box | null> => {
	for (const path of paths) {
		const box = await (
			await import("./camera-borders")
		).detectCamera(tools, path, signal);
		if (box?.conf !== "high") continue;
		const info = await new Media(tools).probe(path, signal);
		return clean({
			x: box.x / info.width,
			y: box.y / info.height,
			w: box.w / info.width,
			h: box.h / info.height,
		});
	}
	return null;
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
		return byBorders(tools, paths, signal);
	}
	const media = new Media(tools),
		frames: Uint8Array[] = [],
		faces: [number, number, number, number][][] = [];
	const per = Math.max(1, Math.ceil(n / Math.max(1, paths.length)));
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
			)) {
				frames.push(frame);
				faces.push(
					(await detectFaces(tools, frame, FW, FH, signal))
						.filter((f) => f[2] >= 14)
						.map(([x, y, w, h]) => [x, y, Math.max(w, h), Math.max(w, h)]),
				);
				break;
			}
			if (frames.length >= n) break;
		}
		if (frames.length >= n) break;
	}
	if (frames.length < 3) return null;
	let groups = groupFaces(faces);
	if (!groups?.length) return byBorders(tools, paths, signal);
	for (const g of groups) {
		const r = Math.max(4, Math.trunc(g.w * 0.5)),
			x0 = Math.trunc(Math.max(0, g.cx - r)),
			x1 = Math.trunc(Math.min(FW, g.cx + r)),
			y0 = Math.trunc(Math.max(0, g.cy - r)),
			y1 = Math.trunc(Math.min(FH, g.cy + r));
		let sum = 0,
			count = 0;
		for (let y = y0; y < y1; y++)
			for (let x = x0; x < x1; x++) {
				const i = (y * FW + x) * 3,
					values = frames.map((f) =>
						Math.round(f[i]! * 0.114 + f[i + 1]! * 0.587 + f[i + 2]! * 0.299),
					),
					mean = values.reduce((a, b) => a + b, 0) / values.length;
				sum += values.reduce((a, b) => a + Math.abs(b - mean), 0);
				count += values.length;
			}
		g.alive = count ? sum / count : 0;
	}
	const live = groups.filter((g) => g.alive >= 2.5);
	groups = live.length ? live : groups;
	const most = Math.max(...groups.map((g) => g.n));
	groups = groups
		.filter((g) => g.n >= most * 0.6)
		.sort((a, b) => b.n - a.n || b.w - a.w)
		.slice(0, 4);
	const edges = new Float32Array(FW * FH);
	for (const frame of frames) {
		for (let y = 1; y < FH - 1; y++)
			for (let x = 1; x < FW - 1; x++) {
				const at = (y * FW + x) * 3;
				const gray = (i: number) =>
					Math.round(frame[i]! * 0.114 + frame[i + 1]! * 0.587 + frame[i + 2]! * 0.299);
				const gradient =
					Math.abs(gray(at + 3) - gray(at - 3)) +
					Math.abs(gray(at + FW * 3) - gray(at - FW * 3));
				if (gradient > 100) edges[y * FW + x]! += 1 / frames.length;
			}
	}
	const col = (c: number, a: number, b: number) => {
		if (c <= 1 || c >= FW - 2) return 0.8;
		let sum = 0,
			count = 0;
		for (let y = Math.max(0, a); y < Math.min(FH, b); y++) {
			sum += Math.max(edges[y * FW + c]!, edges[y * FW + c - 1]!, edges[y * FW + c + 1]!);
			count++;
		}
		return count ? sum / count : 0;
	};
	const row = (r: number, a: number, b: number) => {
		if (r <= 1 || r >= FH - 2) return 0.8;
		let sum = 0,
			count = 0;
		for (let x = Math.max(0, a); x < Math.min(FW, b); x++) {
			sum += Math.max(
				edges[r * FW + x]!,
				edges[(r - 1) * FW + x]!,
				edges[(r + 1) * FW + x]!,
			);
			count++;
		}
		return count ? sum / count : 0;
	};
	const picks = (lo: number, hi: number, score: (i: number) => number, edge: number) => {
		lo = Math.trunc(Math.max(0, lo));
		hi = Math.trunc(Math.min(edge - 1, hi));
		const values = Array.from(
				{ length: Math.max(0, hi - lo + 1) },
				(_, i) => [score(lo + i), lo + i] as [number, number],
			).sort((a, b) => b[0] - a[0] || b[1] - a[1]),
			out: number[] = [];
		for (const [v, i] of values) {
			if (v < 0.3 || out.length >= 8) break;
			if (out.every((j) => Math.abs(i - j) > 6)) out.push(i);
		}
		if (lo <= 1) out.push(0);
		if (hi >= edge - 2) out.push(edge - 1);
		return out.length ? out : [Math.trunc((lo + hi) / 2)];
	};
	const choices = groups
		.map((g) => ({ g, result: bestBox(g.cx, g.cy, g.w, col, row, picks) }))
		.sort((a, b) => b.result[0] - a.result[0]);
	const choice = choices[0]!,
		[score, box, strength] = choice.result;
	if (box && score >= 0.4 && strength >= 0.62) {
		const [x, y, w, h] = box;
		return clean({ x: x / FW, y: y / FH, w: w / FW, h: h / FH });
	}
	return faceBox(choice.g);
};
export const bestBox = (
	cx: number,
	cy: number,
	fw: number,
	col: (c: number, a: number, b: number) => number,
	row: (r: number, a: number, b: number) => number,
	picks: (lo: number, hi: number, score: (i: number) => number, edge: number) => number[],
): [number, [number, number, number, number] | null, number] => {
	const ya = Math.trunc(cy - fw * 1.2),
		yb = Math.trunc(cy + fw * 1.2),
		xa = Math.trunc(cx - fw * 1.2),
		xb = Math.trunc(cx + fw * 1.2);
	const L = picks(cx - fw * 7, cx - fw * 0.5, (c) => col(c, ya, yb), FW),
		R = picks(cx + fw * 0.5, cx + fw * 7, (c) => col(c, ya, yb), FW),
		T = picks(cy - fw * 4, cy - fw * 0.6, (r) => row(r, xa, xb), FH),
		B = picks(cy + fw * 0.6, cy + fw * 4, (r) => row(r, xa, xb), FH);
	let best = -9,
		box: [number, number, number, number] | null = null,
		edges = 0;
	for (const l of L)
		for (const r of R) {
			const w = r - l;
			if (w < fw * 2.2) continue;
			for (const t of T)
				for (const b of B) {
					const h = b - t;
					if (h < fw * 1.6) continue;
					const sides = (col(l, t, b) + col(r, t, b) + row(t, l, r) + row(b, l, r)) / 4,
						aspect = w / h,
						shape = Math.min(
							Math.abs(Math.log(aspect / (16 / 9))),
							Math.abs(Math.log(aspect / (4 / 3))),
						),
						rx = (cx - l) / w,
						ry = (cy - t) / h;
					const where =
							Math.max(0, 0.08 - rx, rx - 0.92) + Math.max(0, 0.1 - ry, ry - 0.75),
						size = 3 <= w / fw && w / fw <= 9 ? 0 : 0.4,
						score =
							2 * sides -
							0.6 * shape -
							3 * where -
							size -
							(0.15 * w * h) / (FW * FH * 0.05);
					if (score > best) {
						best = score;
						box = [l, t, w, h];
						edges = sides;
					}
				}
		}
	return [best, box, edges];
};
