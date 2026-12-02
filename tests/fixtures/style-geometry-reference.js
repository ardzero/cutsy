// Frozen reference 9bfd8818, GPL-3.0-only. Browser geometry differential oracle.
function campGeo(layout) {
	if (layout === "zoom") return { top: 460, h: 1000, hook: 270, cap: 1640 };
	if (layout === "crop") return { top: 0, h: 1920, hook: 300, cap: 1380 };
	if (layout === "podcast") return { top: 0, h: 1920, hook: 200, cap: 960 }; // two speakers: captions on the line between
	return { top: 656, h: 608, hook: 466, cap: 1444 };
}
function tplGeo(look) {
	const g = { ...campGeo(look.layout) },
		m = look.cam;
	if (!m || look.layout === "podcast") return g;
	const stack = m.w >= 99.6 && (m.y <= 0.3 || m.y + m.h >= 99.7);
	if (!stack) return g;
	const top = m.y <= 0.3,
		bh = m.h * 19.2;
	return {
		...g,
		stack: true,
		top: top ? bh : 0,
		h: 1920 - bh,
		cap: top ? bh : 1920 - bh,
		hook: top ? 1920 - 380 : 300,
	};
}
function tplDest(kind, look, b) {
	if (kind === "cam") {
		const m = look.cam || { w: 100, h: 40 };
		return [m.w * 10.8, m.h * 19.2];
	}
	const g = tplGeo(look);
	if (look.layout === "podcast") return [b.w * 16, b.h * 9]; // the speakers are found inside the part drawn
	if (g.stack || look.layout === "crop") return [1080, g.stack ? g.h : 1920];
	if (look.layout === "zoom") return [1080, 1000];
	return [1080, Math.min(1920, (1080 * (b.h * 9)) / (b.w * 16))]; // blurred fill: the whole width, as tall as it is
}
function tplFit(kind, look, b) {
	const [dw, dh] = tplDest(kind, look, b),
		want = dw / dh,
		have = (b.w * 16) / (b.h * 9);
	const w = Math.min(1, want / have),
		h = Math.min(1, have / want);
	return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
