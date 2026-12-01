import { roundEven } from "../../shared/templates";
import { grayFrame } from "./vision";
import type { Tools } from "./tools";
import { Media } from "./media";
import { readFrames } from "./face-detector";
import { corner, overlap } from "./facecam";
import type { Box } from "../../shared/templates";
const W = 320,
	H = 180;
const median = (v: number[]) => {
	v.sort((a, b) => a - b);
	const n = v.length;
	return n % 2 ? v[Math.floor(n / 2)]! : (v[n / 2 - 1]! + v[n / 2]!) / 2;
};
export const peaks = (profile: number[], limit: number): [number, number][] => {
	if (profile.length < 3) return [];
	const med = median([...profile]) || 1,
		out: [number, number][] = [];
	for (let i = 1; i < profile.length - 1; i++)
		if (
			profile[i]! >= profile[i - 1]! &&
			profile[i]! > profile[i + 1]! &&
			profile[i]! > 2.2 * med
		)
			out.push([i, profile[i]! / med]);
	return out.sort((a, b) => b[1] - a[1]).slice(0, limit);
};
export const profiles = (frames: Uint8Array[]): [number[], number[]] => {
	const cols = Array.from({ length: W - 1 }, () => [] as number[]),
		rows = Array.from({ length: H - 1 }, () => [] as number[]);
	for (const frame of frames) {
		for (let x = 0; x < W - 1; x++) {
			let sum = 0;
			for (let y = 0; y < H; y++)
				sum += Math.abs(frame[y * W + x + 1]! - frame[y * W + x]!);
			cols[x]!.push(sum);
		}
		for (let y = 0; y < H - 1; y++) {
			let sum = 0;
			for (let x = 0; x < W; x++)
				sum += Math.abs(frame[(y + 1) * W + x]! - frame[y * W + x]!);
			rows[y]!.push(sum);
		}
	}
	return [cols.map(median), rows.map(median)];
};
export const plausible = (
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	still: number[],
	light: number[],
	game: number,
	share = 0.3,
): number | null => {
	const bw = (x1 - x0) / W,
		bh = (y1 - y0) / H,
		aspect = (bw * W) / Math.max(1e-6, bh * H);
	if (bw < 0.12 || bw > 0.6 || bh < 0.12 || bh > 0.6 || aspect < 0.55 || aspect > 3.2)
		return null;
	const inside: number[] = [],
		lights: number[] = [];
	for (let y = Math.trunc(y0); y < Math.trunc(y1); y++)
		for (let x = Math.trunc(x0); x < Math.trunc(x1); x++) {
			inside.push(still[y * W + x]!);
			lights.push(light[y * W + x]!);
		}
	if (!inside.length) return null;
	const cut = Math.max(6, 0.35 * game),
		moving = median([...inside]);
	if (
		moving > cut ||
		inside.filter((v) => v > cut).length / inside.length > share ||
		lights.reduce((a, b) => a + b, 0) / lights.length <
			(0.3 * light.reduce((a, b) => a + b, 0)) / light.length
	)
		return null;
	return moving;
};
type Candidate = {
	x: number;
	y: number;
	x1: number;
	y1: number;
	score: number;
	moving: number;
	key: [number, number];
};
export const localBoxes = (
	vertical: [number, number][],
	horizontal: [number, number][],
	still: number[],
	light: number[],
): Candidate[] => {
	const game = median([...still]),
		xs = [...new Set([0, W, ...vertical.slice(0, 10).map((v) => v[0])])].sort(
			(a, b) => a - b,
		),
		ys = [...new Set([0, H, ...horizontal.slice(0, 10).map((v) => v[0])])].sort(
			(a, b) => a - b,
		),
		vs = new Map(vertical),
		hs = new Map(horizontal),
		out: Candidate[] = [];
	for (let i = 0; i < xs.length; i++)
		for (const x1 of xs.slice(i + 1))
			for (let j = 0; j < ys.length; j++)
				for (const y1 of ys.slice(j + 1)) {
					const x = xs[i]!,
						y = ys[j]!,
						scores = [vs.get(x), vs.get(x1), hs.get(y), hs.get(y1)].filter(
							(v): v is number => v !== undefined,
						);
					if (scores.length < 2) continue;
					const moving = plausible(x, y, x1, y1, still, light, game);
					if (moving === null) continue;
					const strength = Math.min(...scores);
					out.push({
						x,
						y,
						x1,
						y1,
						score: roundEven(strength * 100) / 100,
						moving,
						key: [strength, (x1 - x) * (y1 - y)],
					});
				}
	return out.sort((a, b) => b.key[0] - a.key[0] || b.key[1] - a.key[1]);
};
export const detectCamera = async (
	tools: Tools,
	path: string,
	signal: AbortSignal,
	ask?: (path: string) => Promise<{ looked: boolean; box: Box | null }>,
): Promise<{
	x: number;
	y: number;
	w: number;
	h: number;
	conf: "high" | "low";
	score: number;
	corner: string;
} | null> => {
	const info = await new Media(tools).probe(path, signal),
		frames: Uint8Array[] = [];
	const rate = info.duration > 0 ? Math.max(24 / info.duration, 0.02) : 0.2;
	for await (const frame of readFrames(
		tools,
		path,
		W,
		H,
		signal,
		0,
		info.duration,
		Number(rate.toFixed(4)),
		"",
		true,
	)) {
		const gray = grayFrame(frame, W, H);
		frames.push(gray);
		if (frames.length >= 24) break;
	}
	if (frames.length < 4) return null;
	const still: number[] = [],
		light: number[] = [];
	for (let i = 0; i < W * H; i++) {
		const values = frames.map((f) => f[i]!),
			mean = Math.fround(
				values.reduce((sum, v) => Math.fround(sum + v), 0) / values.length,
			);
		light.push(mean);
		const variance = values.reduce((sum, v) => {
			const delta = Math.fround(v - mean);
			return Math.fround(sum + Math.fround(delta * delta));
		}, 0);
		still.push(Math.fround(Math.sqrt(Math.fround(variance / values.length))));
	}
	const [vx, hy] = profiles(frames),
		v = peaks(vx, 40),
		h = peaks(hy, 40),
		found = v.length && h.length ? localBoxes(v, h, still, light) : [];
	let selected = found[0];
	let hinted: Box | null = null;
	if (ask) {
		const answer = await ask(path);
		if (answer.looked && !answer.box) return null;
		if (answer.looked && answer.box) {
			const ranked = [...found].sort(
				(a, b) => overlap(b, answer.box!) - overlap(a, answer.box!),
			);
			if (ranked[0] && overlap(ranked[0], answer.box) >= 0.35) selected = ranked[0];
			else hinted = answer.box;
		}
	}
	if (!selected && !hinted) return null;
	let full: Uint8Array | null = null;
	for await (const frame of readFrames(
		tools,
		path,
		info.width,
		info.height,
		signal,
		Math.max(0, info.duration / 2),
		1 / 30,
		30,
		"",
		true,
	)) {
		full = frame;
		break;
	}
	if (!full) return null;
	const columns = new Float64Array(info.width - 1),
		rows = new Float64Array(info.height - 1);
	const fullGray = grayFrame(full, info.width, info.height);
	const gray = (i: number) => fullGray[i / 3]!;
	for (let yy = 0; yy < info.height; yy++)
		for (let xx = 0; xx < info.width; xx++) {
			const i = (yy * info.width + xx) * 3,
				value = gray(i);
			if (xx < info.width - 1) columns[xx]! += Math.abs(value - gray(i + 3));
			if (yy < info.height - 1) rows[yy]! += Math.abs(value - gray(i + info.width * 3));
		}
	let spread = Math.max(4, 1.5 * Math.max(info.width / W, info.height / H));
	const line = (profile: Float64Array, approx: number, edge: number, extent: number) => {
		if (Math.abs(approx - edge) <= 0.02 * extent) return edge;
		const lo = Math.max(0, Math.trunc(approx - spread)),
			hi = Math.min(profile.length, Math.trunc(approx + spread) + 1);
		let best = lo;
		for (let i = lo + 1; i < hi; i++) if (profile[i]! > profile[best]!) best = i;
		return hi > lo ? best : approx;
	};
	if (hinted) {
		spread = Math.max(spread, 0.12 * Math.max(info.width, info.height));
		const l = line(columns, hinted.x * info.width, 0, info.width),
			t = line(rows, hinted.y * info.height, 0, info.height),
			r = line(columns, (hinted.x + hinted.w) * info.width, info.width, info.width),
			b = line(rows, (hinted.y + hinted.h) * info.height, info.height, info.height);
		const small = {
			x: (l * W) / info.width,
			y: (t * H) / info.height,
			x1: (r * W) / info.width,
			y1: (b * H) / info.height,
		};
		const moving = plausible(
			small.x,
			small.y,
			small.x1,
			small.y1,
			still,
			light,
			median([...still]),
			1,
		);
		if (r - l >= info.width * 0.12 && b - t >= info.height * 0.12 && moving !== null)
			selected = { ...small, key: [0, 0], score: 0, moving };
		spread = Math.max(4, 1.5 * Math.max(info.width / W, info.height / H));
	}
	if (!selected) return null;
	const left = line(columns, (selected.x * info.width) / W, 0, info.width),
		top = line(rows, (selected.y * info.height) / H, 0, info.height),
		right = line(columns, (selected.x1 * info.width) / W, info.width, info.width),
		bottom = line(rows, (selected.y1 * info.height) / H, info.height, info.height);
	if (right - left < info.width * 0.12 || bottom - top < info.height * 0.12) return null;
	const x = roundEven(left),
		y = roundEven(top),
		w = roundEven(right - left),
		hh = roundEven(bottom - top);
	const conf = selected.moving <= Math.max(3, 0.25 * median([...still])) ? "high" : "low";
	return {
		x,
		y,
		w,
		h: hh,
		score: selected.score,
		conf,
		corner: corner(x, y, x + w, y + hh, info.width, info.height),
	};
};
