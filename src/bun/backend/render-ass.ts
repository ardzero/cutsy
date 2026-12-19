import { drawable } from "./brain/roman";
import metrics from "../../../assets/reference-font-metrics.json";
import { openSync } from "fontkit";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	cleanLook,
	FONTS,
	roundEven,
	type Caption,
	type Heading,
} from "../../shared/templates";
import type { Word } from "../../shared/model";
const W = 1080,
	H = 1920;
const bgr = (s: string) => s.slice(4, 6) + s.slice(2, 4) + s.slice(0, 2);
export const cleanASS = (s: string) =>
	String(s)
		.replace(/[{}\\]/g, "")
		// oxlint-disable-next-line eslint/no-control-regex -- intentionally strips ASCII control characters
		.replace(/[\x00-\x1f\x7f]+/g, " ")
		.trim();
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9']/g, "");
export const timestamp = (t: number) => {
	t = Math.max(0, t);
	return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${(t % 60).toFixed(2).padStart(5, "0")}`;
};
const n = (v: number) => String(roundEven(v));
export class CaptionFont {
	readonly font;
	readonly asc: number;
	readonly desc: number;
	readonly cap: number;
	constructor(
		path: string,
		readonly name: string,
	) {
		this.font = openSync(path) as import("fontkit").Font;
		const d = readFileSync(path);
		let os = 0;
		for (let i = 0; i < d.readUInt16BE(4); i++)
			if (d.toString("ascii", 12 + i * 16, 16 + i * 16) === "OS/2")
				os = d.readUInt32BE(20 + i * 16);
		this.asc = d.readUInt16BE(os + 74);
		this.desc = d.readUInt16BE(os + 76);
		this.cap = d.readInt16BE(os + 88) || Math.trunc(this.font.unitsPerEm * 0.7);
	}
	em(size: number) {
		return (size * this.font.unitsPerEm) / (this.asc + this.desc);
	}
	width(text: string, size: number) {
		const table = (
			metrics as Record<
				string,
				{ advances: Record<string, number>; kern: Record<string, number> }
			>
		)[this.name];
		const chars = Array.from(text);
		if (table && chars.every((ch) => table.advances[ch] !== undefined))
			return (
				(chars.reduce(
					(sum, ch, i) =>
						sum + table.advances[ch]! + (i ? table.kern[chars[i - 1] + ch] || 0 : 0),
					0,
				) *
					this.em(size)) /
				200
			);
		return (
			(this.font.layout(text).positions.reduce((sum, p) => sum + p.xAdvance, 0) *
				this.em(size)) /
			this.font.unitsPerEm
		);
	}
	shift(size: number) {
		return (((this.asc - this.desc) / 2 - this.cap / 2) * size) / (this.asc + this.desc);
	}
}
const cache = new Map<string, CaptionFont>();
export const getFont = (name: string, folder: string) => {
	const files: Record<string, string> = {
		...FONTS,
		"Noto Nastaliq Urdu": "NotoNastaliqUrdu-Bold.ttf",
		"Noto Sans Devanagari": "NotoSansDevanagari-Bold.ttf",
	};
	const path = join(folder, files[name] || FONTS["Poppins ExtraBold"]);
	let f = cache.get(path);
	if (!f) {
		f = new CaptionFont(path, name);
		cache.set(path, f);
	}
	return f;
};
export const roundBox = (x0: number, y0: number, x1: number, y1: number, r: number) =>
	`m ${n(x0 + r)} ${n(y0)} l ${n(x1 - r)} ${n(y0)} b ${n(x1)} ${n(y0)} ${n(x1)} ${n(y0)} ${n(x1)} ${n(y0 + r)} l ${n(x1)} ${n(y1 - r)} b ${n(x1)} ${n(y1)} ${n(x1)} ${n(y1)} ${n(x1 - r)} ${n(y1)} l ${n(x0 + r)} ${n(y1)} b ${n(x0)} ${n(y1)} ${n(x0)} ${n(y1)} ${n(x0)} ${n(y1 - r)} l ${n(x0)} ${n(y0 + r)} b ${n(x0)} ${n(y0)} ${n(x0)} ${n(y0)} ${n(x0 + r)} ${n(y0)}`;
export const splitHook = (hook: string): [string, string[]] => {
	const text = hook.replace(/\uFE0F|\u200D|[\u{1F3FB}-\u{1F3FF}]/gu, "");
	const rx = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/gu;
	return [
		text
			.replace(rx, "")
			.replace(/\s{2,}/g, " ")
			.trim(),
		(text.match(rx) || []).slice(0, 2),
	];
};
export const captionGroups = (words: Word[], per: number) => {
	const out: Word[][] = [];
	let cur: Word[] = [];
	for (const w of words) {
		if (
			cur.length &&
			(cur.length >= per ||
				cur.reduce((a, x) => a + Array.from(x.w).length, 0) + Array.from(w.w).length >
					16 ||
				w.s - cur.at(-1)!.e > 0.45 ||
				/[.?!]$/.test(cur.at(-1)!.w))
		) {
			out.push(cur);
			cur = [];
		}
		cur.push(w);
	}
	if (cur.length) out.push(cur);
	return out;
};
export type ASSInfo = {
	emoji: { ch: string; x: number; y: number; size: number }[];
	bottom?: number;
};
export const splitLines = (
	words: string[],
	count: number,
	widest: (lines: string[]) => number,
) => {
	let best: string[] = [];
	let width = Infinity;
	const visit = (start: number, left: number, acc: string[]) => {
		if (left === 1) {
			const lines = [...acc, words.slice(start).join(" ")],
				w = widest(lines);
			if (w < width) {
				width = w;
				best = lines;
			}
			return;
		}
		for (let cut = start + 1; cut < words.length - left + 2; cut++)
			visit(cut, left - 1, [...acc, words.slice(start, cut).join(" ")]);
	};
	visit(0, count, []);
	return best;
};
export const hookEvents = (
	hook: string,
	dur: number,
	y: number,
	look: Heading,
	folder: string,
	info?: ASSInfo,
	emojiAvailable = false,
) => {
	const f = getFont(look.font, folder),
		base = getFont("Poppins ExtraBold", folder);
	let size = roundEven(
		(look.size * (base.cap / (base.asc + base.desc))) / (f.cap / (f.asc + f.desc)),
	);
	let [text, emoji] = splitHook(hook);
	if (look.upper) text = text.toUpperCase();
	if (!info || !emojiAvailable) emoji = [];
	const words = text.split(/\s+/).filter(Boolean);
	if (!words.length && !emoji.length) return [];
	const extra = (sz: number) => emoji.length * (f.em(sz) * 1.02 + sz * 0.16);
	const widths = (ls: string[], sz: number) =>
		ls.map((l, i) => f.width(l, sz) + (i === ls.length - 1 ? extra(sz) : 0));
	let lines = [words.join(" ")];
	for (const count of [1, 2]) {
		if (count > Math.max(1, words.length)) break;
		if (words.length)
			lines = splitLines(words, count, (ls) => Math.max(...widths(ls, size)));
		if (Math.max(...widths(lines, size)) <= 900) break;
	}
	let widest = Math.max(...widths(lines, size));
	if (widest > 900) {
		size = Math.max(40, Math.trunc((size * 900) / widest));
		widest = Math.max(...widths(lines, size));
	}
	const lh = f.em(size) * 1.16,
		bw = widest + 72,
		bh = lh * lines.length + 44,
		x0 = (W - bw) / 2,
		y0 = y - bh / 2;
	const span = `${timestamp(0)},${timestamp(dur)}`;
	const ev = look.bg
		? [
				`Dialogue: 3,${span},Hook,,0,0,0,,{\\an7\\pos(0,0)\\fad(160,0)\\c&H${bgr(look.bgc)}&\\p1}${roundBox(x0, y0, x0 + bw, y0 + bh, Math.min(26, bh / 2))}{\\p0}`,
			]
		: [];
	const txt =
		`\\fn${look.font}\\c&H${bgr(look.color)}&` +
		(look.outline ? `\\bord${look.outline}\\3c&H000000&` : "");
	lines.forEach((line, i) => {
		const mid = y - (lh * (lines.length - 1)) / 2 + i * lh;
		let cx = W / 2;
		if (emoji.length && i === lines.length - 1) {
			const tw = f.width(line, size);
			cx -= extra(size) / 2;
			let x = W / 2 - (tw + extra(size)) / 2 + tw + size * 0.16;
			for (const ch of emoji) {
				info!.emoji.push({
					ch,
					x: roundEven(x),
					y: roundEven(mid - (f.em(size) * 1.02) / 2),
					size: roundEven(f.em(size) * 1.02),
				});
				x += f.em(size) * 1.02 + size * 0.16;
			}
		}
		if (line)
			ev.push(
				`Dialogue: 4,${span},Hook,,0,0,0,,{\\an5\\pos(${n(cx)},${n(mid - f.shift(size))})\\fad(160,0)\\fs${size}${txt}}${line}`,
			);
	});
	if (info) info.bottom = y0 + bh;
	return ev;
};
export type Place = [number, number, number];
export const placedGroups = (groups: Word[][], places: Place[], start: number) => {
	const out: Word[][] = [],
		spots: [number, number][] = [];
	const at = (w: Word) => {
		const i = places.findIndex((p) => w.s - start < p[1]);
		return i < 0 ? places.length - 1 : i;
	};
	for (const group of groups) {
		let cur: Word[] = [],
			here = 0;
		for (const word of group) {
			const i = at(word);
			if (cur.length && places[i]![2] !== places[here]![2]) {
				out.push(cur);
				spots.push([places[here]![2], places[here]![1]]);
				cur = [];
			}
			cur.push(word);
			here = i;
		}
		out.push(cur);
		let last = here;
		while (last + 1 < places.length && places[last + 1]![2] === places[here]![2]) last++;
		spots.push([places[here]![2], places[last]![1]]);
	}
	return { groups: out, spots };
};
export const buildASS = (
	input: {
		words: Word[];
		start: number;
		end: number;
		hook: string;
		cap: Caption;
		heading: Heading;
		hookY: number;
		capY: number;
		highlight?: string[];
		note?: string;
		script?: string;
		places?: Place[];
		info?: ASSInfo;
		emojiAvailable?: boolean;
	},
	folder: string,
) => {
	const { start, end, hookY } = input;
	let heading = input.heading;
	if (input.script === "ur" || input.script === "hi") {
		const letters = Array.from(input.hook).filter((ch) => /\p{L}/u.test(ch));
		const range =
			input.script === "ur"
				? /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/u
				: /[\u0900-\u097F]/u;
		if (
			letters.length &&
			letters.filter((ch) => range.test(ch)).length >= letters.length / 2
		)
			heading = {
				...heading,
				font: input.script === "ur" ? "Noto Nastaliq Urdu" : "Noto Sans Devanagari",
				upper: false,
			};
	}
	const cap = cleanLook({ cap: input.cap }).cap;
	const script = input.script || "",
		scriptFont =
			script === "ur"
				? "Noto Nastaliq Urdu"
				: script === "hi"
					? "Noto Sans Devanagari"
					: "";
	const st = {
		font: scriptFont || cap.font,
		size: scriptFont ? Math.trunc(cap.size * (script === "ur" ? 1.3 : 1.05)) : cap.size,
		base: bgr(cap.color),
		active: bgr(cap.hi),
		strong: bgr(cap.key),
		outline: cap.outline,
		shadow: cap.shadow ? 4 : 0,
		pop: cap.anim === "pop" ? cap.pop : 100,
	};
	let head = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Cap,${st.font},${st.size},&H00${st.base},&H00${st.base},&H00000000,&H70000000,0,0,0,0,100,100,0,0,1,${st.outline},${st.shadow},5,0,0,0,1\nStyle: Hook,Poppins ExtraBold,96,&H0014100E,&H0014100E,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1\nStyle: Note,Poppins ExtraBold,46,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,4,0,5,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
	const ev = heading.show
		? hookEvents(
				cleanASS(input.hook),
				end - start,
				hookY,
				heading,
				folder,
				input.info,
				input.emojiAvailable,
			)
		: [];
	const note = cleanASS(input.note || "").slice(0, 60);
	if (note) {
		const f = getFont("Poppins ExtraBold", folder);
		let size = 46;
		if (f.width(note, size) > 940)
			size = Math.max(26, Math.trunc((size * 940) / f.width(note, size)));
		ev.push(
			`Dialogue: 4,${timestamp(0)},${timestamp(end - start)},Note,,0,0,0,,{\\an5\\pos(540,${n((input.info?.bottom || hookY) + 50)})\\fs${size}}${note}`,
		);
	}
	const inside = (cap.show ? input.words : [])
		.filter((w) => w.s >= start - 0.05 && w.s < end)
		.map((w) => ({ ...w, w: cleanASS(w.w) }))
		.filter((w) => w.w)
		.sort((a, b) => a.s - b.s);
	inside
		.slice(0, -1)
		.forEach((w, i) => (w.e = Math.max(w.s, Math.min(w.e, inside[i + 1]!.s))));
	let groups = captionGroups(inside, cap.per);
	let spots: [number, number][] | undefined;
	if (input.places?.length && groups.length) {
		const placed = placedGroups(groups, input.places, start);
		groups = placed.groups;
		spots = placed.spots;
	}
	const strong = new Set((input.highlight || []).map(key).filter(Boolean));
	const f = getFont(st.font, folder);
	const event = (layer: number, a: number, b: number, t: string) =>
		ev.push(`Dialogue: ${layer},${timestamp(a)},${timestamp(b)},Cap,,0,0,0,,${t}`);
	for (let gi = 0; gi < groups.length; gi++) {
		const g = groups[gi]!;
		let gs = Math.max(0, g[0]!.s - start),
			ge = Math.min(g.at(-1)!.e + 0.25, groups[gi + 1]?.[0]?.s ?? end) - start;
		if (spots) ge = Math.min(ge, Math.max(spots[gi]![1], gs + 0.1));
		if (ge - gs < 0.02) continue;
		const cy = spots?.[gi]?.[0] ?? input.capY,
			texts = g.map((x) => {
				const t = x.w.replace(/[.,;:]+$/, "");
				return cap.upper && !scriptFont ? t.toUpperCase() : t;
			});
		let size = st.size;
		if (scriptFont) {
			const wide = f.width(texts.join(" "), size);
			if (wide > 960) size = Math.max(36, Math.trunc((size * 960) / wide));
			const pos = `\\an5\\pos(540,${n(cy - f.shift(size))})\\fs${size}`;
			const line = (on: number) =>
				texts
					.map(
						(t, i) =>
							`{\\c&H${cap.anim !== "none" && (i === on || (cap.anim === "fill" && i < on)) ? st.active : strong.has(key(g[i]!.w)) ? st.strong : st.base}&}${t}`,
					)
					.join(" ");
			if (cap.anim === "none") {
				event(1, gs, ge, `{${pos}}${line(-1)}`);
				continue;
			}
			g.forEach((w, i) => {
				const a = Math.max(gs, w.s - start),
					b = g[i + 1] ? g[i + 1]!.s - start : ge;
				if (b - a >= 0.02) event(1, a, b, `{${pos}}${line(i)}`);
			});
			continue;
		}
		if (!texts.every(drawable)) {
			const line = texts.join(" "),
				fs = Math.max(
					44,
					Math.min(
						Math.trunc(st.size * 0.7),
						Math.trunc((1500 / Math.max(1, Array.from(line).length)) * 1.6),
					),
				);
			ev.push(
				`Dialogue: 1,${timestamp(gs)},${timestamp(ge)},Cap,,60,60,0,,{\\an5\\pos(540,${n(cy)})\\q0\\fs${fs}}${line}`,
			);
			continue;
		}
		const gapAt = (sz: number) =>
			f.width("n n", sz) -
			2 * f.width("n", sz) +
			((2 * st.outline + 6) * sz) / st.size +
			(cap.anim === "box" ? sz * 0.2 : 0);
		let gap = gapAt(size),
			total = texts.reduce((a, t) => a + f.width(t, size), 0) + gap * (texts.length - 1);
		if (total > 960) {
			size = Math.max(36, Math.trunc((size * 960) / total));
			gap = gapAt(size);
			total = texts.reduce((a, t) => a + f.width(t, size), 0) + gap * (texts.length - 1);
		}
		let x = (W - total) / 2;
		const box = (
			a: number,
			b: number,
			x0: number,
			y0: number,
			x1: number,
			y1: number,
			r: number,
			color: string,
		) =>
			event(
				0,
				a,
				b,
				`{\\an7\\pos(0,0)\\bord0\\shad0\\c&H${color}&\\p1}${roundBox(x0, y0, x1, y1, r)}{\\p0}`,
			);
		const ch = (f.cap * size) / (f.asc + f.desc);
		if (cap.bg)
			box(
				gs,
				ge,
				x - size * 0.28,
				cy - ch / 2 - ch * 0.55,
				x + total + size * 0.28,
				cy + ch / 2 + ch * 0.55,
				Math.min(size * 0.22, ch),
				bgr(cap.bgc),
			);
		g.forEach((w, i) => {
			const t = texts[i]!,
				wd = f.width(t, size),
				p =
					st.pop > 100
						? Math.max(104, Math.min(st.pop, 100 + Math.trunc(2200 / Math.max(wd, 1))))
						: 100;
			const pos = `\\an5\\pos(${n(x + wd / 2)},${n(cy - f.shift(size))})\\fs${size}`,
				cx = x + wd / 2;
			x += wd + gap;
			const a = Math.max(gs, w.s - start),
				b = g[i + 1] ? g[i + 1]!.s - start : ge,
				base = strong.has(key(w.w)) ? st.strong : st.base;
			if (cap.anim === "none") {
				event(1, gs, ge, `{${pos}\\c&H${base}&}${t}`);
				return;
			}
			if (a - gs >= 0.02) event(1, gs, a, `{${pos}\\c&H${base}&}${t}`);
			if (b - a >= 0.02) {
				if (cap.anim === "pop")
					event(
						2,
						a,
						b,
						`{${pos}\\c&H${st.active}&\\fscx94\\fscy94\\t(0,90,\\fscx${p}\\fscy${p})\\t(90,200,\\fscx${p - 5}\\fscy${p - 5})}${t}`,
					);
				else if (cap.anim === "box") {
					box(
						a,
						b,
						cx - wd / 2 - size * 0.16,
						cy - ch / 2 - ch * 0.42,
						cx + wd / 2 + size * 0.16,
						cy + ch / 2 + ch * 0.42,
						Math.min(size * 0.16, ch),
						st.active,
					);
					event(2, a, b, `{${pos}\\bord0\\shad0\\c&H${base}&}${t}`);
				} else event(2, a, b, `{${pos}\\c&H${st.active}&}${t}`);
			}
			if (ge - b >= 0.02)
				event(
					1,
					b,
					ge,
					cap.anim === "pop"
						? `{${pos}\\c&H${base}&\\fscx${p - 5}\\fscy${p - 5}\\t(0,90,\\fscx100\\fscy100)}${t}`
						: `{${pos}\\c&H${cap.anim === "fill" ? st.active : base}&}${t}`,
				);
		});
	}
	return head + ev.join("\n") + "\n";
};
