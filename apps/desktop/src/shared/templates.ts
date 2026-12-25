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

export const FONTS: Record<string, string> = {
	"Poppins ExtraBold": "Poppins-ExtraBold.ttf",
	"Poppins Black": "Poppins-Black.ttf",
	Anton: "Anton-Regular.ttf",
	"Archivo Black": "ArchivoBlack-Regular.ttf",
	"Bebas Neue": "BebasNeue-Regular.ttf",
	Bangers: "Bangers-Regular.ttf",
	"Luckiest Guy": "LuckiestGuy-Regular.ttf",
	"Lilita One": "LilitaOne-Regular.ttf",
	"Titan One": "TitanOne-Regular.ttf",
	"Permanent Marker": "PermanentMarker-Regular.ttf",
	Righteous: "Righteous-Regular.ttf",
};

export const ANIMS: Record<string, string> = {
	pop: "Pop",
	box: "Box",
	fill: "Fill",
	none: "Plain",
};

export const LAYOUT_NAMES: Record<string, string> = {
	blur: "Full + blur",
	zoom: "Zoomed in",
	crop: "Fill the screen",
	left: "Fill, keep the left side",
	right: "Fill, keep the right side",
	fit: "Full frame on black",
	split: "Split screen (two people)",
	gameplay: "Gameplay + facecam in the corner",
	podcast: "Podcast split (follows the camera)",
};

export const CAP_LANGS: Record<string, string> = {
	rom: "Hinglish (Roman Urdu / Hindi)",
	en: "English",
	ur: "Urdu",
	hi: "Hindi",
	es: "Spanish",
	pt: "Portuguese",
	fr: "French",
	de: "German",
	it: "Italian",
	id: "Indonesian",
	tr: "Turkish",
};

export const KEEP_LANGS = new Set(
	"en hi ur es pt fr de it nl pl tr ro sv no nb da fi cs sk hu id ms tl ca hr sl et lv lt sq sw af eu gl is ga cy".split(
		" ",
	),
);

export const SCRIPT_NOTE: Record<string, string> = {
	rom: " Write it in Roman letters, the way people type Urdu or Hindi in chats (Hinglish), English words they mix in staying English; never in Urdu or Devanagari script.",
	ur: " Write it in Urdu script (as Urdu is written, right to left), never in Roman letters.",
	hi: " Write it in Hindi, in Devanagari script, never in Roman letters.",
};

const LEGACY: Record<string, Partial<Caption>> = {
	bounce: {},
	hype: { font: "Anton", size: 152, hi: "FF3C3C", key: "FFD700", per: 2, pop: 114 },
	clean: { size: 100, hi: "FFD76B", outline: 5, upper: false, per: 4, pop: 106 },
};

const record = (v: unknown): Record<string, unknown> =>
	v !== null && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: {};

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
	const layout = Object.hasOwn(LAYOUT_NAMES, String(raw.layout))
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
	cleanLook({ cap: LEGACY[preset] ?? {}, layout });

const builtin = (
	id: string,
	name: string,
	cap: Partial<Caption> = {},
	layout = "blur",
	hook: Partial<Heading> = {},
	cam: Box | null = null,
): TemplateRecord => ({
	id,
	name,
	look: cleanLook({ cap, hook, layout, cam }),
	builtin: true,
});

export const BUILTIN_TEMPLATES: TemplateRecord[] = [
	builtin("b-bounce", "Bounce"),
	builtin("b-hype", "Hype", LEGACY.hype),
	builtin("b-clean", "Clean", LEGACY.clean),
	builtin("b-box", "Box", {
		anim: "box",
		font: "Poppins Black",
		hi: "FF2E63",
		outline: 0,
		shadow: true,
		size: 118,
	}),
	builtin("b-fill", "Fill", {
		anim: "fill",
		font: "Titan One",
		hi: "4ADE80",
		outline: 8,
		size: 112,
		per: 4,
		upper: false,
	}),
	builtin("b-word", "One word", {
		font: "Luckiest Guy",
		hi: "FFE600",
		outline: 9,
		size: 172,
		per: 1,
		pop: 108,
	}),
	builtin(
		"b-minimal",
		"Minimal",
		{ anim: "none", outline: 0, shadow: true, size: 80, per: 5, upper: false, y: 76 },
		"blur",
		{ show: false },
	),
	builtin("b-full", "Full screen", LEGACY.hype, "crop"),
	builtin("b-podcast", "Podcast split", {}, "podcast"),
	builtin("b-cam", "Cam on top", {}, "crop", {}, { x: 0, y: 0, w: 100, h: 40 }),
];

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
