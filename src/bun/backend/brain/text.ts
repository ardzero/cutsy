// Adapted from reference studio/brain.py and games.py. Copyright (c) 2026 reference contributors. MIT.
import { pickSchema, type Pick } from "../../../shared/model";
import gameData from "../../../../assets/reference-games.json";
import prompts from "../../../../assets/reference-prompts.json";
import { toRoman } from "./roman";
import { number } from "./signals";
const controls = /[\x00-\x1f\x7f]+/g;
const links =
	/(?:https?:\/\/|www\.)\S+|\b[\p{L}\p{N}_-]+\.(?:com|net|org|io|gg|tv|ly|me|co|xyz|app|link|shop)\b\S*|@[\p{L}\p{N}_]+/giu;
const categories = new Set([
	"funny",
	"fail",
	"clutch",
	"rage",
	"shock",
	"take",
	"story",
	"other",
]);
const limit = (text: string, length: number) => [...text].slice(0, length).join("");
const valueText = (value: unknown) => String(value || "");
export function safeText(value: unknown, max = 200): string {
	return limit(valueText(value).replace(controls, " ").replaceAll("<", "‹").trim(), max);
}
export function postText(value: unknown, max: number): string {
	return limit(
		valueText(value)
			.replace(controls, " ")
			.replace(links, "")
			.replace(/\s{2,}/g, " ")
			.trim(),
		max,
	);
}
export function hookText(value: unknown): string {
	let text = toRoman(postText(value, 90));
	const emoji = [...text].find((ch) => prompts.HOOK_EMOJI.includes(ch)) ?? "";
	text = text
		.replace(/[\u{1f000}-\u{1faff}\u2600-\u27bf\ufe0f\u200d]/gu, "")
		.replace(/\s{2,}/g, " ")
		.replace(/^[ .]+|[ .]+$/g, "");
	const letters = [...text].filter((ch) => /\p{L}/u.test(ch));
	if (
		letters.length &&
		letters.filter((ch) => ch !== ch.toLowerCase()).length > letters.length * 0.7
	)
		text = text.toLowerCase();
	text = limit(text, 64).trimEnd();
	text = text.slice(0, 1).toUpperCase() + text.slice(1);
	return text ? `${text} ${emoji}`.trim() : emoji;
}
const normalizeGame = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
export function gameName(game: string): string {
	const normalized = normalizeGame(game);
	for (const [name, aliases] of gameData.games as [string, string[], string[]][]) {
		if (
			normalized === normalizeGame(name) ||
			aliases.some((alias) => normalizeGame(alias) === normalized)
		)
			return name;
	}
	return limit(game, 40);
}
export function gameTags(game: string): string[] {
	if (!game) return [];
	const normalized = normalizeGame(game);
	for (const [name, aliases, tags] of gameData.games as [string, string[], string[]][]) {
		if ([name, ...aliases, ...tags].some((alias) => normalizeGame(alias) === normalized))
			return [...tags];
	}
	const tag = game.replace(/[^\p{L}\p{N}_]/gu, "");
	return tag ? [limit(tag, 30)] : [];
}
export function tidy(
	candidate: Record<string, unknown>,
	start: number,
	end: number,
	game = "",
): Pick {
	const category = valueText(candidate.category ?? "other").toLowerCase();
	const tags = (Array.isArray(candidate.hashtags) ? candidate.hashtags : [])
		.filter(
			(tag) =>
				typeof tag === "string" || (typeof tag === "number" && Number.isInteger(tag)),
		)
		.map((tag) => limit(String(tag).replace(/[^\p{L}\p{N}_]/gu, ""), 30));
	for (const raw of gameTags(game)) {
		const tag = limit(raw.replace(/[^\p{L}\p{N}_]/gu, ""), 30);
		if (tag && !tags.some((existing) => existing.toLowerCase() === tag.toLowerCase()))
			tags.push(tag);
	}
	const highlights = Array.isArray(candidate.highlight_words)
		? candidate.highlight_words
		: [];
	return pickSchema.parse({
		start,
		end,
		score: Math.max(0, Math.min(100, Math.trunc(number(candidate.score)))),
		category: categories.has(category) ? category : "other",
		hook: hookText(candidate.hook),
		title: toRoman(postText(candidate.title, 100)),
		description: toRoman(postText(candidate.description, 300)),
		hashtags: tags.filter(Boolean).slice(0, 8),
		highlight_words: highlights.slice(0, 8).map((word) => toRoman(postText(word, 30))),
		reason: postText(candidate.reason, 200),
	});
}
export function sameWord(old: string, next: string): boolean {
	const a = old.toLowerCase().replace(/[^a-z0-9]/g, ""),
		b = next.toLowerCase().replace(/[^a-z0-9]/g, "");
	return !b || (/\d/.test(b) && [...next].length <= 12) || sequenceRatio(a, b) >= 0.45;
}
export function sequenceRatio(a: string, b: string): number {
	if (!a.length && !b.length) return 1;
	function matches(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
		let bestA = aStart,
			bestB = bStart,
			best = 0,
			previous = new Map<number, number>();
		for (let i = aStart; i < aEnd; i++) {
			const current = new Map<number, number>();
			for (let j = bStart; j < bEnd; j++)
				if (a[i] === b[j]) {
					const length = (previous.get(j - 1) ?? 0) + 1;
					current.set(j, length);
					if (length > best) {
						best = length;
						bestA = i - length + 1;
						bestB = j - length + 1;
					}
				}
			previous = current;
		}
		if (!best) return 0;
		return (
			best +
			matches(aStart, bestA, bStart, bestB) +
			matches(bestA + best, aEnd, bestB + best, bEnd)
		);
	}
	return (2 * matches(0, a.length, 0, b.length)) / (a.length + b.length);
}
export function focusNote(focus: string): string {
	const value = limit(
		valueText(focus)
			.replace(controls, " ")
			.replaceAll("<", "‹")
			.replaceAll("{", "(")
			.replaceAll("}", ")")
			.trim(),
		300,
	);
	return value ? prompts.FOCUS.replace("{focus}", value) : "";
}
export function gameRules(game: string): string {
	if (!game) return "";
	return prompts.GAME_RULES.replace(
		"{game}",
		safeText(gameName(game) || game, 40),
	).replace("{tags}", gameTags(game).join(", ") || "the game's own tags");
}
