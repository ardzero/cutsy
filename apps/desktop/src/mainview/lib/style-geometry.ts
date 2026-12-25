import type { Box, Look } from "../../shared/templates";
export const tplGeo = (look: Look) => {
	const base =
		look.layout === "zoom"
			? { top: 460, h: 1000, hook: 270, cap: 1640 }
			: look.layout === "crop"
				? { top: 0, h: 1920, hook: 300, cap: 1380 }
				: look.layout === "podcast"
					? { top: 0, h: 1920, hook: 200, cap: 960 }
					: { top: 656, h: 608, hook: 466, cap: 1444 };
	const m = look.cam;
	if (
		!m ||
		look.layout === "podcast" ||
		!(m.w >= 99.6 && (m.y <= 0.3 || m.y + m.h >= 99.7))
	)
		return { ...base, stack: false };
	const top = m.y <= 0.3,
		bh = m.h * 19.2;
	return {
		...base,
		stack: true,
		top: top ? bh : 0,
		h: 1920 - bh,
		cap: top ? bh : 1920 - bh,
		hook: top ? 1540 : 300,
	};
};
export const tplDest = (kind: string, look: Look, b: Box) => {
	if (kind === "cam") {
		const m = look.cam || { w: 100, h: 40 };
		return [m.w * 10.8, m.h * 19.2];
	}
	const g = tplGeo(look);
	if (look.layout === "podcast") return [b.w * 16, b.h * 9];
	if (g.stack || look.layout === "crop") return [1080, g.stack ? g.h : 1920];
	if (look.layout === "zoom") return [1080, 1000];
	return [1080, Math.min(1920, (1080 * (b.h * 9)) / (b.w * 16))];
};
export const tplFit = (kind: string, look: Look, b: Box) => {
	const [dw, dh] = tplDest(kind, look, b),
		want = dw! / dh!,
		have = (b.w * 16) / (b.h * 9);
	const w = Math.min(1, want / have),
		h = Math.min(1, have / want);
	return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
};
export const TPL_WORDS = [
	"no",
	"way",
	"he",
	"actually",
	"did",
	"that",
	"bro",
	"this",
	"is",
	"insane",
];
