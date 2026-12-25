import type { Caption, Heading, Look } from "../../shared/templates";

const CAP_BASE: Partial<Caption> = {
	color: "FFFFFF",
	key: "FFFFFF",
	outline: 0,
	shadow: false,
	upper: false,
	pop: 100,
	bg: false,
	bgc: "000000",
	y: null,
};
const cap = (name: string, patch: Partial<Caption>): [string, Partial<Caption>] => [
	name,
	{ ...CAP_BASE, ...patch },
];

export const CAP_PRESETS: [string, Partial<Caption>][] = [
	cap("Classic pop", {
		anim: "pop",
		font: "Poppins ExtraBold",
		hi: "FFF000",
		outline: 7,
		size: 128,
		per: 3,
		upper: true,
		pop: 112,
	}),
	cap("Big word", {
		anim: "pop",
		font: "Luckiest Guy",
		hi: "FFE600",
		outline: 10,
		shadow: true,
		size: 186,
		per: 1,
		upper: true,
		pop: 108,
		y: 50,
	}),
	cap("Subtitle", {
		anim: "none",
		font: "Poppins ExtraBold",
		hi: "FFFFFF",
		size: 74,
		per: 5,
		bg: true,
		bgc: "0E1014",
		y: 84,
	}),
	cap("Purple box", {
		anim: "box",
		font: "Poppins Black",
		hi: "7C3AED",
		shadow: true,
		size: 112,
		per: 3,
		upper: true,
		y: 66,
	}),
	cap("Karaoke", {
		anim: "fill",
		font: "Titan One",
		hi: "4ADE80",
		outline: 8,
		size: 108,
		per: 4,
		y: 74,
	}),
	cap("Comic", {
		anim: "pop",
		font: "Bangers",
		hi: "FF8B33",
		key: "FFE600",
		outline: 10,
		shadow: true,
		size: 150,
		per: 2,
		upper: true,
		pop: 116,
		y: 32,
	}),
	cap("Banner", {
		anim: "fill",
		font: "Bebas Neue",
		color: "0E1014",
		hi: "E11D48",
		key: "0E1014",
		size: 150,
		per: 3,
		upper: true,
		bg: true,
		bgc: "FFE600",
		y: 18,
	}),
	cap("Marker", {
		anim: "pop",
		font: "Permanent Marker",
		hi: "FF2E63",
		key: "6BD7FF",
		shadow: true,
		size: 118,
		per: 3,
		pop: 106,
		y: 58,
	}),
	cap("Quiet", {
		anim: "none",
		font: "Righteous",
		hi: "FFFFFF",
		shadow: true,
		size: 82,
		per: 5,
		y: 90,
	}),
];

const HOOK_BASE: Partial<Heading> = {
	font: "Poppins ExtraBold",
	color: "FFFFFF",
	bg: false,
	bgc: "FFFFFF",
	outline: 0,
};
const hook = (name: string, patch: Partial<Heading>): [string, Partial<Heading>] => [
	name,
	{ ...HOOK_BASE, ...patch },
];

export const HOOK_PRESETS: [string, Partial<Heading>][] = [
	hook("White box", { color: "0E1014", bg: true }),
	hook("Dark box", { bg: true, bgc: "0E1014" }),
	hook("Orange box", { font: "Poppins Black", bg: true, bgc: "FF8B33" }),
	hook("Outline", { outline: 6 }),
	hook("Comic", { font: "Bangers", color: "FFE600", outline: 8 }),
	hook("Plain", {}),
];

const NO_CAM_LOOK = { r: 0, bw: 0, bc: "FFFFFF" };
const layout = (
	name: string,
	kind: string,
	cam: Look["cam"] = null,
	cam_style = NO_CAM_LOOK,
): [string, Partial<Look>] => [name, { layout: kind, cam, cam_style }];

export const LAYOUT_PRESETS: [string, Partial<Look>][] = [
	layout("Full + blur", "blur"),
	layout("Zoomed in", "zoom"),
	layout("Fill the screen", "crop"),
	layout("Podcast split", "podcast"),
	layout("Cam on top", "crop", { x: 0, y: 0, w: 100, h: 40 }),
	layout("Cam at the bottom", "crop", { x: 0, y: 60, w: 100, h: 40 }),
	layout(
		"Cam in the corner",
		"crop",
		{ x: 4, y: 4, w: 44, h: 17 },
		{ r: 18, bw: 4, bc: "FFFFFF" },
	),
	layout(
		"Round cam",
		"crop",
		{ x: 5, y: 4, w: 34, h: 19.1 },
		{ r: 50, bw: 6, bc: "FFFFFF" },
	),
	layout("Keep left", "left"),
	layout("Keep right", "right"),
	layout("Black bars", "fit"),
	layout("Split screen", "split"),
	layout("Gameplay + facecam", "gameplay"),
];
