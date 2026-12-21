import { roundEven } from "../../shared/templates";
import type { Tools } from "./tools";
import { grayFrame, openFaceDetector, readFrames, resizeGray } from "./vision";
export type Face = [number, number, number, number];
export type CropBox = { x: number; y: number; w: number; h: number };
export type LayoutMode = "full" | "split" | "fit";
export type SplitPlan = {
	fps: number;
	frames: number;
	w: number;
	h: number;
	segments: { a: number; b: number; mode: LayoutMode; boxes: CropBox[] }[];
};
export const even = (value: number): number => Math.max(2, (Math.trunc(value) >> 1) << 1);
export const cuts = (diffs: number[]): number[] => {
	const out: number[] = [];
	for (let i = 1; i < diffs.length; i++) {
		const near = [
			...diffs.slice(Math.max(1, i - 12), i),
			...diffs.slice(i + 1, i + 13),
		].sort((a, b) => a - b);
		const usual = near[Math.floor(near.length / 2)] ?? 0;
		if (
			diffs[i]! > 14 &&
			diffs[i]! > 3 * usual + 6 &&
			(!out.length || i - out.at(-1)! >= 4)
		)
			out.push(i);
	}
	return out;
};
export const fullBox = (face: Face, width: number, height: number): CropBox => {
	const w = even(Math.min(width, (height * 1080) / 1920));
	return {
		x: face[0] > w / 2 ? even(Math.max(0, Math.min(width - w, face[0] - w / 2))) : 0,
		y: 0,
		w,
		h: even(height),
	};
};
export const halfBox = (
	face: Face,
	other: Face,
	width: number,
	height: number,
): CropBox => {
	const [cx, cy, , fh] = face,
		aspect = 1080 / 960,
		gap = Math.abs(other[0] - cx);
	let w = Math.max(fh * 3.6, height * 0.45) * aspect;
	w = Math.max(Math.min(w, gap * 1.04), width * 0.25);
	w = Math.min(w, width, height * aspect);
	const h = w / aspect,
		mid = (cx + other[0]) / 2;
	let x = cx - w / 2;
	x = cx < other[0] ? Math.min(x, mid + w * 0.12 - w) : Math.max(x, mid - w * 0.12);
	x = Math.max(cx - w * 0.72, Math.min(x, cx - w * 0.28));
	x = Math.max(0, Math.min(width - w, x));
	const y = Math.max(0, Math.min(height - h, cy - h * 0.52));
	return { x: x >= 1 ? even(x) : 0, y: y >= 1 ? even(y) : 0, w: even(w), h: even(h) };
};
export const layoutOf = (
	faces: Face[],
	width: number,
	height: number,
): { mode: LayoutMode; boxes: CropBox[] } => {
	const people = faces.filter((face) => face[2] >= width * 0.05);
	if (people.length === 1)
		return { mode: "full", boxes: [fullBox(people[0]!, width, height)] };
	if (people.length === 2)
		return {
			mode: "split",
			boxes: [
				halfBox(people[0]!, people[1]!, width, height),
				halfBox(people[1]!, people[0]!, width, height),
			],
		};
	return { mode: "fit", boxes: [] };
};
export const graph = (plan: SplitPlan, prefilter = ""): string => {
	const n = plan.segments.length;
	if (!n) throw new Error("Cannot render an empty split plan");
	const crop = (box: CropBox) => `crop=${box.w}:${box.h}:${box.x}:${box.y}`;
	const out = [
		`[0:v]${prefilter}fps=${plan.fps},format=yuv420p` +
			(n > 1
				? `,split=${n}` + Array.from({ length: n }, (_, i) => `[s${i}]`).join("")
				: "[s0]"),
	];
	for (const [i, segment] of plan.segments.entries()) {
		const cut =
			`[s${i}]trim=start_frame=${segment.a}` +
			(i < n - 1 ? `:end_frame=${segment.b}` : "") +
			",setpts=PTS-STARTPTS";
		if (segment.mode === "full")
			out.push(`${cut},${crop(segment.boxes[0]!)},scale=1080:1920,setsar=1[p${i}]`);
		else if (segment.mode === "split")
			out.push(
				`${cut},split=2[t${i}][u${i}]`,
				`[t${i}]${crop(segment.boxes[0]!)},scale=1080:960,setsar=1[ta${i}]`,
				`[u${i}]${crop(segment.boxes[1]!)},scale=1080:960,setsar=1[ua${i}]`,
				`[ta${i}][ua${i}]vstack,drawbox=x=0:y=957:w=1080:h=6:color=black:t=fill[p${i}]`,
			);
		else {
			const fg = Math.min(1920, even(roundEven((1080 * plan.h) / plan.w)));
			out.push(
				`${cut},split=2[a${i}][b${i}]`,
				`[a${i}]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=6:2,scale=1080:1920,eq=brightness=-0.14:saturation=1.15[bg${i}]`,
				`[b${i}]scale=1080:${fg}[fg${i}]`,
				`[bg${i}][fg${i}]overlay=0:(H-h)/2,setsar=1[p${i}]`,
			);
		}
	}
	if (n > 1) {
		out.push(
			plan.segments.map((_, i) => `[p${i}]`).join("") + `concat=n=${n}:v=1:a=0[v0]`,
		);
		return out.join(";") + ";";
	}
	return out.join(";").replace("[p0]", "[v0]") + ";";
};
export const capPlaces = (plan: SplitPlan): [number, number, number][] =>
	plan.segments.map((s) => [
		s.a / plan.fps,
		s.b / plan.fps,
		{ split: 960, full: 1450, fit: 1444 }[s.mode],
	]);

export type Look = { frame: number; faces: Face[]; patches: number[][] };
type Track = {
	cx: number;
	cy: number;
	w: number;
	seen: Map<number, Face>;
	patches: number[][];
};
export const tracks = (looks: Look[], aw: number): Track[] => {
	const result: Track[] = [];
	for (const [n, look] of looks.entries()) {
		const big = Math.max(0, ...look.faces.map((f) => f[2]));
		const taken = new Set<number>();
		for (const { face, patch } of look.faces
			.map((face, i) => ({ face, patch: look.patches[i]! }))
			.sort((a, b) => b.face[2] - a.face[2])) {
			const [cx, cy, w] = face;
			if (w < big * 0.5) continue;
			let best: number | null = null,
				distance = Infinity;
			for (const [k, t] of result.entries()) {
				const d = Math.abs(t.cx - cx) + 0.5 * Math.abs(t.cy - cy);
				if (!taken.has(k) && d < Math.max(aw * 0.1, t.w * 1.2) && d < distance) {
					best = k;
					distance = d;
				}
			}
			if (best === null) {
				result.push({ cx, cy, w, seen: new Map(), patches: [] });
				best = result.length - 1;
			}
			const t = result[best]!;
			taken.add(best);
			t.seen.set(n, face);
			t.patches.push(patch);
			const k = t.seen.size;
			t.cx += (cx - t.cx) / k;
			t.cy += (cy - t.cy) / k;
			t.w += (w - t.w) / k;
		}
	}
	return result;
};
export const alive = (track: Track): boolean => {
	if (track.patches.length < 5) return true;
	const count = track.patches.length,
		size = track.patches[0]!.length;
	let total = 0;
	for (let i = 0; i < size; i++) {
		let mean = 0;
		for (const patch of track.patches) mean = Math.fround(mean + patch[i]!);
		mean = Math.fround(mean / count);
		for (const patch of track.patches) total += Math.abs(Math.fround(patch[i]! - mean));
	}
	return total / (count * size) >= 1.2;
};
export const presence = (
	seen: Map<number, Face>,
	count: number,
	hold: number,
	short: number,
): boolean[] => {
	const on = Array.from({ length: count }, (_, i) => seen.has(i));
	if (on.filter(Boolean).length < Math.max(1, count * 0.08)) return on.fill(false);
	const runs = (value: boolean) => {
		const out: [number, number][] = [];
		let i = 0;
		while (i < count) {
			let j = i;
			while (j < count && on[j] === on[i]) j++;
			if (on[i] === value) out.push([i, j]);
			i = j;
		}
		return out;
	};
	for (const [i, j] of runs(false)) if (j - i < hold) on.fill(true, i, j);
	for (const [i, j] of runs(true))
		if (j - i < short && count >= short) on.fill(false, i, j);
	return on;
};
const median = (values: number[]) =>
	values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
export const shot = (
	looks: Look[],
	a: number,
	b: number,
	fps: number,
	aw: number,
): [number, number, Face[]][] => {
	if (!looks.length) return [[a, b, []]];
	const count = looks.length,
		perSecond = fps / 5,
		all = tracks(looks, aw),
		live = all.filter(alive),
		people = live.length ? live : all;
	const on = people.map((t) =>
		count < perSecond * 1.5
			? (Array(count).fill(t.seen.size >= Math.max(1, count * 0.3)) as boolean[])
			: presence(t.seen, count, Math.trunc(2 * perSecond), Math.trunc(perSecond)),
	);
	const stretches: { a: number; b: number; who: number[] }[] = [];
	for (let n = 0; n < count; n++) {
		const who = people.flatMap((_, k) => (on[k]![n] ? [k] : [])),
			last = stretches.at(-1);
		if (last && JSON.stringify(last.who) === JSON.stringify(who)) last.b = n + 1;
		else stretches.push({ a: n, b: n + 1, who });
	}
	while (stretches.length > 1) {
		let i = 0;
		for (let k = 1; k < stretches.length; k++)
			if (stretches[k]!.b - stretches[k]!.a < stretches[i]!.b - stretches[i]!.a) i = k;
		if (stretches[i]!.b - stretches[i]!.a >= perSecond) break;
		const side = [i - 1, i + 1].filter((k) => k >= 0 && k < stretches.length);
		let k = side[0]!;
		for (const j of side)
			if (stretches[j]!.b - stretches[j]!.a > stretches[k]!.b - stretches[k]!.a) k = j;
		const lo = Math.min(i, k),
			hi = Math.max(i, k);
		stretches.splice(lo, hi - lo + 1, {
			a: stretches[lo]!.a,
			b: stretches[hi]!.b,
			who: stretches[k]!.who,
		});
	}
	return stretches.map((s, i) => [
		i === 0 ? a : looks[s.a]!.frame,
		i === stretches.length - 1 ? b : looks[stretches[i + 1]!.a]!.frame,
		s.who
			.map((k) => {
				const t = people[k]!,
					got = [...t.seen].filter(([n]) => s.a <= n && n < s.b).map(([, f]) => f),
					faces = got.length ? got : [...t.seen.values()];
				return [0, 1, 2, 3].map((j) => median(faces.map((f) => f[j]!))) as Face;
			})
			.sort((a, b) => {
				for (let j = 0; j < 4; j++) if (a[j] !== b[j]) return a[j]! - b[j]!;
				return 0;
			}),
	]);
};
export const build = (
	diffs: number[],
	looks: Look[],
	width: number,
	height: number,
	aw: number,
	fps: number,
): SplitPlan => {
	const edges = [0, ...cuts(diffs), diffs.length],
		segments: SplitPlan["segments"] = [];
	for (let i = 0; i < edges.length - 1; i++)
		for (const [a, b, people] of shot(
			looks.filter((x) => edges[i]! <= x.frame && x.frame < edges[i + 1]!),
			edges[i]!,
			edges[i + 1]!,
			fps,
			aw,
		)) {
			const { mode, boxes } = layoutOf(
					people.map((f) => f.map((v) => (v * width) / aw) as Face),
					width,
					height,
				),
				last = segments.at(-1);
			const same =
				last &&
				last.mode === mode &&
				last.boxes.length === boxes.length &&
				last.boxes.every((p, i) => {
					const q = boxes[i]!;
					return (
						Math.abs(p.x - q.x) < width * 0.05 &&
						Math.abs(p.y - q.y) < height * 0.07 &&
						Math.abs(p.w - q.w) < width * 0.06
					);
				});
			if (last && (same || b - a < fps * 0.4)) last.b = b;
			else segments.push({ a, b, mode, boxes });
		}
	while (segments.length > 60) {
		let i = 0;
		for (let k = 1; k < segments.length; k++)
			if (segments[k]!.b - segments[k]!.a < segments[i]!.b - segments[i]!.a) i = k;
		if (i) segments[i - 1]!.b = segments[i]!.b;
		else segments[1]!.a = segments[0]!.a;
		segments.splice(i, 1);
	}
	return { fps, frames: diffs.length, w: width, h: height, segments };
};

export const grayPatch = (
	bgr: Uint8Array,
	width: number,
	height: number,
	outputWidth: number,
	outputHeight: number,
	box?: { x: number; y: number; w: number; h: number },
): number[] =>
	resizeGray(
		grayFrame(bgr, width, height),
		width,
		height,
		outputWidth,
		outputHeight,
		box,
		!box,
	);

export const planSplit = async (
	tools: Tools,
	source: string,
	start: number,
	end: number,
	width: number,
	height: number,
	signal: AbortSignal,
	prefilter = "",
): Promise<SplitPlan | null> => {
	if (width / Math.max(1, height) < 1.2) return null;
	tools.path("face-detector");
	const aw = Math.min(480, even(width));
	const ah = even(roundEven((aw * height) / width));
	const fps = 30;
	const diffs: number[] = [];
	const looks: Look[] = [];
	let previous: number[] | null = null;
	let n = 0;
	const detector = openFaceDetector(tools, aw, ah, signal);
	try {
		for await (const frame of readFrames(
			tools,
			source,
			aw,
			ah,
			signal,
			start,
			end - start,
			fps,
			prefilter,
		)) {
			const gray = grayFrame(frame, aw, ah);
			const small = resizeGray(gray, aw, ah, 64, 36);
			const diff = previous
				? small.reduce((sum, v, i) => sum + Math.abs(v - previous![i]!), 0) / small.length
				: 0;
			diffs.push(diff);
			previous = small;
			if (n % 5 === 0 || diff > 14) {
				const found = (await detector.detect(frame, 70)).filter(
					(f) => f[2] >= aw * 0.035,
				);
				const faces = found.map(([x, y, w, h]) => [x + w / 2, y + h / 2, w, h] as Face);
				const patches = found.map(([x, y, w, h]) =>
					resizeGray(
						gray,
						aw,
						ah,
						24,
						24,
						{
							x: Math.max(0, Math.trunc(x)),
							y: Math.max(0, Math.trunc(y)),
							w: Math.trunc(x + w) + 1 - Math.max(0, Math.trunc(x)),
							h: Math.trunc(y + h) + 1 - Math.max(0, Math.trunc(y)),
						},
						false,
					),
				);
				looks.push({ frame: n, faces, patches });
			}
			n++;
		}
	} finally {
		await detector.close();
	}
	return diffs.length ? build(diffs, looks, width, height, aw, fps) : null;
};
