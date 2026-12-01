import { roundEven } from "../../shared/templates";
import type { Tools } from "./tools";
import { readFrames, detectFaces } from "./face-detector";
import { build, grayPatch, even, type Look, type SplitPlan, type Face } from "./split";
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
	const aw = Math.min(480, even(width)),
		ah = even(roundEven((aw * height) / width)),
		fps = 30;
	const diffs: number[] = [],
		looks: Look[] = [];
	let previous: number[] | null = null,
		n = 0;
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
		const small = grayPatch(frame, aw, ah, 64, 36);
		const diff = previous
			? small.reduce((sum, v, i) => sum + Math.abs(v - previous![i]!), 0) / small.length
			: 0;
		diffs.push(diff);
		previous = small;
		if (n % 5 === 0 || diff > 14) {
			const found = (await detectFaces(tools, frame, aw, ah, signal, 70)).filter(
				(f) => f[2] >= aw * 0.035,
			);
			const faces = found.map(([x, y, w, h]) => [x + w / 2, y + h / 2, w, h] as Face);
			const patches = found.map(([x, y, w, h]) =>
				grayPatch(frame, aw, ah, 24, 24, {
					x: Math.max(0, Math.trunc(x)),
					y: Math.max(0, Math.trunc(y)),
					w: Math.trunc(x + w) + 1 - Math.max(0, Math.trunc(x)),
					h: Math.trunc(y + h) + 1 - Math.max(0, Math.trunc(y)),
				}),
			);
			looks.push({ frame: n, faces, patches });
		}
		n++;
	}
	return diffs.length ? build(diffs, looks, width, height, aw, fps) : null;
};
