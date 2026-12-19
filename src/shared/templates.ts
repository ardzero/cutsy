import reference from "../../assets/reference-templates.json";

export type Box = { x: number; y: number; w: number; h: number };
export type Caption = {
	show: boolean;
	anim: string;
	font: string;
	color: string;
	hi: string;
	key: string;
	outline: number;
	shadow: boolean;
	size: number;
	per: number;
	upper: boolean;
	pop: number;
	y: number | null;
	bg: boolean;
	bgc: string;
};
export type Heading = {
	show: boolean;
	y: number | null;
	font: string;
	color: string;
	bg: boolean;
	bgc: string;
	outline: number;
	size: number;
	upper: boolean;
};
export type Look = {
	cap: Caption;
	hook: Heading;
	layout: string;
	cam: Box | null;
	cam_src: Box | null;
	game_src: Box | null;
	cam_style: { r: number; bw: number; bc: string };
};
export const FONTS = reference.FONTS;
export const ANIMS = reference.ANIMS;
export const LAYOUT_NAMES = reference.LAYOUT_NAMES;
const record = (v: unknown): Record<string, unknown> =>
	v !== null && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: {};
// Python round uses ties to even, including negative numbers.
export const roundEven = (v: number) => {
	const lo = Math.floor(v);
	return v - lo === 0.5 ? lo + (lo % 2 === 0 ? 0 : 1) : Math.round(v);
};
const looseBool = (v: unknown) =>
	Array.isArray(v)
		? v.length > 0
		: v !== null && typeof v === "object"
			? Object.keys(v).length > 0
			: Boolean(v);
const numeric = (v: unknown): number =>
	v === null ||
	v === undefined ||
	v === "" ||
	!["number", "string", "boolean"].includes(typeof v)
		? NaN
		: Number(v);
const num = (v: unknown, lo: number, hi: number, fallback: number) =>
	Number.isFinite(numeric(v))
		? Math.max(lo, Math.min(hi, roundEven(numeric(v))))
		: fallback;
const hex = (v: unknown, fallback: string) => {
	const s = String(v || "")
		.trim()
		.replace(/^#+/, "")
		.toUpperCase();
	return /^[0-9A-F]{6}$/.test(s) ? s : fallback;
};
const pct = (v: unknown) =>
	Number.isFinite(numeric(v))
		? Math.max(5, Math.min(95, roundEven(numeric(v) * 10) / 10))
		: null;
export const cleanBox = (value: unknown, destination = false): Box | null => {
	const v = record(value);
	if (![v.x, v.y, v.w, v.h].every((x) => Number.isFinite(numeric(x)))) return null;
	const limit = destination ? 100 : 1;
	const w = Math.max(destination ? 15 : 0, Math.min(limit, numeric(v.w)));
	const h = Math.max(destination ? 8 : 0, Math.min(limit, numeric(v.h)));
	const x = Math.max(0, Math.min(destination ? limit - w : limit, numeric(v.x)));
	const y = Math.max(0, Math.min(destination ? limit - h : limit, numeric(v.y)));
	const precision = destination ? 10 : 10000;
	const round = (n: number) => roundEven(n * precision) / precision;
	return {
		x: round(x),
		y: round(y),
		w: round(destination ? w : Math.max(0.03, Math.min(w, 1 - x))),
		h: round(destination ? h : Math.max(0.03, Math.min(h, 1 - y))),
	};
};
export const cleanLook = (value: unknown): Look => {
	const raw = record(value),
		c = record(raw.cap),
		h = record(raw.hook),
		cs = record(raw.cam_style);
	const font = (v: unknown) =>
		typeof v === "string" && Object.hasOwn(FONTS, v) ? v : "Poppins ExtraBold";
	const layout = reference.LAYOUTS.includes(String(raw.layout))
		? String(raw.layout)
		: "blur";
	const bg = h.bg === undefined ? true : looseBool(h.bg);
	return {
		cap: {
			show: c.show === undefined ? true : looseBool(c.show),
			anim: typeof c.anim === "string" && Object.hasOwn(ANIMS, c.anim) ? c.anim : "pop",
			font: font(c.font),
			color: hex(c.color, "FFFFFF"),
			hi: hex(c.hi, "FFF000"),
			key: hex(c.key, hex(c.color, "FFFFFF")),
			outline: num(c.outline, 0, 14, 7),
			shadow: looseBool(c.shadow),
			size: num(c.size, 60, 200, 132),
			per: num(c.per, 1, 5, 3),
			upper: c.upper === undefined ? true : looseBool(c.upper),
			pop: num(c.pop, 100, 120, 112),
			y: pct(c.y),
			bg: looseBool(c.bg),
			bgc: hex(c.bgc, "000000"),
		},
		hook: {
			show: h.show === undefined ? true : looseBool(h.show),
			y: pct(h.y),
			font: font(h.font),
			color: hex(h.color, "0E1014"),
			bg,
			bgc: hex(h.bgc, "FFFFFF"),
			outline: num(h.outline, 0, 14, bg ? 0 : 6),
			size: num(h.size, 60, 160, 96),
			upper: looseBool(h.upper),
		},
		layout,
		cam: layout === "podcast" ? null : cleanBox(raw.cam, true),
		cam_src: cleanBox(raw.cam_src),
		game_src: cleanBox(raw.game_src),
		cam_style: {
			r: num(cs.r, 0, 50, 0),
			bw: num(cs.bw, 0, 24, 0),
			bc: hex(cs.bc, "FFFFFF"),
		},
	};
};
export const legacyLook = (preset = "bounce", layout = "blur"): Look =>
	cleanLook({
		cap: {
			...reference._CAP,
			...reference.LEGACY[preset as keyof typeof reference.LEGACY],
		},
		hook: reference._HOOK,
		layout,
	});
export const BUILTIN_TEMPLATES = reference.BUILTIN.map((t) => ({
	...t,
	look: cleanLook(t.look),
	builtin: true,
}));
export const cleanTemplateName = (v: unknown) =>
	Array.from(
		String(v || "")
			// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
			.replace(/[\x00-\x1f\x7f<>{}]+/g, " ")
			.replace(/\s+/g, " ")
			.trim(),
	)
		.slice(0, 40)
		.join("");

export interface TemplateRecord {
	id: string;
	name: string;
	look: Look;
	builtin: boolean;
	hq?: boolean;
}
export interface TemplateCatalog {
	builtin: TemplateRecord[];
	own: TemplateRecord[];
	default: string;
	fonts: Record<string, string>;
	anims: Record<string, string>;
	layouts: Record<string, string>;
	em: Record<string, number>;
	hk: Record<string, number>;
	sample_cam?: Box | null;
	sample_v?: number;
}
