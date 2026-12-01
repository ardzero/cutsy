// Adapted from the frozen reference; attribution and MIT terms in NOTICE.
import { gameTags } from "./brain/text";
const STOP = new Set([
	"aap",
	"abhi",
	"about",
	"above",
	"accha",
	"acha",
	"actual",
	"actually",
	"after",
	"again",
	"against",
	"all",
	"also",
	"always",
	"among",
	"and",
	"another",
	"any",
	"anyone",
	"anything",
	"apna",
	"are",
	"around",
	"ass",
	"aur",
	"bahut",
	"basically",
	"because",
	"been",
	"before",
	"being",
	"between",
	"bhai",
	"bhi",
	"bitch",
	"bitches",
	"bohot",
	"both",
	"bro",
	"but",
	"came",
	"can",
	"cannot",
	"chat",
	"come",
	"could",
	"damn",
	"definitely",
	"dick",
	"did",
	"does",
	"doing",
	"done",
	"dont",
	"down",
	"dude",
	"each",
	"else",
	"even",
	"ever",
	"every",
	"everyone",
	"everything",
	"find",
	"first",
	"for",
	"from",
	"fuck",
	"fucked",
	"fucking",
	"gave",
	"get",
	"gets",
	"getting",
	"give",
	"going",
	"gone",
	"gonna",
	"good",
	"got",
	"great",
	"guys",
	"had",
	"hai",
	"hain",
	"has",
	"have",
	"having",
	"here",
	"him",
	"his",
	"ho",
	"honestly",
	"how",
	"hum",
	"into",
	"isko",
	"its",
	"jab",
	"just",
	"kaise",
	"kar",
	"karo",
	"keep",
	"kind",
	"kiya",
	"know",
	"koi",
	"kuch",
	"kya",
	"kyun",
	"last",
	"left",
	"lekin",
	"let",
	"like",
	"literally",
	"little",
	"look",
	"looking",
	"made",
	"main",
	"make",
	"makes",
	"man",
	"many",
	"matlab",
	"may",
	"maybe",
	"mean",
	"mein",
	"mera",
	"more",
	"most",
	"much",
	"must",
	"myself",
	"nahi",
	"nahin",
	"need",
	"never",
	"next",
	"nigga",
	"niggas",
	"nigger",
	"nobody",
	"not",
	"nothing",
	"now",
	"obviously",
	"off",
	"okay",
	"once",
	"one",
	"only",
	"onto",
	"other",
	"our",
	"out",
	"over",
	"own",
	"par",
	"people",
	"phir",
	"porn",
	"probably",
	"pussy",
	"put",
	"rape",
	"really",
	"right",
	"sab",
	"said",
	"same",
	"say",
	"says",
	"see",
	"seriously",
	"sex",
	"she",
	"shit",
	"should",
	"since",
	"some",
	"someone",
	"something",
	"still",
	"stream",
	"such",
	"sure",
	"tab",
	"take",
	"tera",
	"tha",
	"than",
	"that",
	"the",
	"theek",
	"their",
	"them",
	"then",
	"there",
	"these",
	"they",
	"thing",
	"things",
	"think",
	"this",
	"those",
	"though",
	"through",
	"time",
	"toh",
	"too",
	"took",
	"totally",
	"try",
	"tum",
	"under",
	"until",
	"upon",
	"use",
	"usko",
	"very",
	"video",
	"wanna",
	"want",
	"was",
	"way",
	"we",
	"well",
	"went",
	"were",
	"what",
	"when",
	"where",
	"whether",
	"which",
	"while",
	"who",
	"whole",
	"why",
	"will",
	"with",
	"without",
	"wo",
	"woh",
	"won",
	"would",
	"yaar",
	"ye",
	"yeah",
	"yeh",
	"yes",
	"you",
	"your",
]);
const CATEGORY_TAGS = {
	funny: "funny",
	fail: "fails",
	clutch: "clutch",
	rage: "rage",
	shock: "shocking",
	take: "hottake",
	story: "storytime",
};
const FILLER = ["shorts", "clips", "viral"];
const CHANNEL_NOISE = new Set([
	"channel",
	"clips",
	"gaming",
	"highlights",
	"kick",
	"live",
	"official",
	"stream",
	"tiktok",
	"tv",
	"twitch",
	"youtube",
]);
const textOf = (value: unknown): string => String(value || "");
export const tag = (value: unknown): string => {
	const text = textOf(value)
		.replace(/[^A-Za-z0-9]/g, "")
		.toLowerCase()
		.slice(0, 30);
	return text.length < 3 || /^\d+$/.test(text) || STOP.has(text) ? "" : text;
};
export const channelTag = (uploader: unknown): string => {
	const text = tag(
		(textOf(uploader).match(/[A-Za-z0-9]+/g) ?? [])
			.filter((word) => !CHANNEL_NOISE.has(word.toLowerCase()))
			.join(""),
	);
	return text.length >= 3 && text.length <= 25 ? text : "";
};
export const numbered = (title: unknown): string[] =>
	[...textOf(title).matchAll(/\b([A-Za-z]{2,12})\s+(\d{1,2})\b/g)]
		.filter((match) => !STOP.has(match[1]!.toLowerCase()))
		.map((match) => tag(match[1]! + match[2]!));
export const keywords = (text: unknown, title: unknown = "", count = 2): string[] => {
	const raw = textOf(text).trim().split(/\s+/).filter(Boolean);
	const inTitle = new Set(
		(textOf(title).match(/[A-Za-z][A-Za-z0-9']{2,19}/g) ?? []).map((word) =>
			word.toLowerCase(),
		),
	);
	const scores = new Map<string, number>();
	raw.forEach((part, index) => {
		const match = part.match(/[A-Za-z][A-Za-z0-9']{2,19}/);
		if (!match) return;
		const word = match[0].replace(/^'+|'+$/g, "").toLowerCase();
		if (STOP.has(word) || word.length < 4 || !tag(word)) return;
		const first = [...part][0]!;
		const name =
			first.toUpperCase() === first &&
			first.toLowerCase() !== first &&
			index > 0 &&
			!/[.?!]$/.test(raw[index - 1]!);
		scores.set(
			word,
			(scores.get(word) ?? 0) + 1 + (name ? 2 : 0) + (inTitle.has(word) ? 2 : 0),
		);
	});
	return [...scores.keys()]
		.filter((word) => scores.get(word)! >= 2)
		.sort(
			(a, b) =>
				scores.get(b)! - scores.get(a)! ||
				b.length - a.length ||
				(a < b ? -1 : a > b ? 1 : 0),
		)
		.slice(0, count);
};
export const make = (
	text: unknown = "",
	title: unknown = "",
	uploader: unknown = "",
	game: string | null = null,
	category: unknown = "other",
	aiTags: readonly unknown[] | null = [],
	limit = 5,
): string[] => {
	const output: string[] = [];
	const add = (value: unknown) => {
		const cleaned = tag(value);
		if (cleaned && !output.includes(cleaned) && output.length < limit)
			output.push(cleaned);
	};
	gameTags(game ?? "")
		.slice(0, 1)
		.forEach(add);
	add(channelTag(uploader));
	(aiTags ?? []).slice(0, 2).forEach(add);
	keywords(text, title).forEach(add);
	numbered(title).slice(0, 1).forEach(add);
	add(CATEGORY_TAGS[textOf(category).toLowerCase() as keyof typeof CATEGORY_TAGS] ?? "");
	for (const filler of FILLER) if (output.length < 3) add(filler);
	return output;
};
export interface HashtagClip {
	start: number;
	end: number;
	description?: string;
	category?: string;
	hashtags?: string[];
	fixed_description?: boolean;
	hashtags_in_description?: boolean;
}
export const apply = <T extends HashtagClip>(
	clip: T,
	words: readonly { w?: string; s?: number }[],
	title = "",
	uploader = "",
	game: string | null = null,
): T => {
	if (clip.fixed_description) return clip;
	const text = words
		.filter((word) => clip.start <= (word.s ?? -1) && (word.s ?? -1) <= clip.end)
		.map((word) => word.w ?? "")
		.join(" ");
	const tags = make(
		text,
		title,
		uploader,
		game,
		clip.category ?? "other",
		clip.hashtags ?? [],
	);
	const description = textOf(clip.description)
		.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "")
		.trim();
	const line = tags.map((value) => `#${value}`).join(" ");
	Object.assign(clip, {
		hashtags: tags,
		hashtags_in_description: true,
		description: description ? `${description}\n\n${line}`.trim() : line,
	});
	return clip;
};
