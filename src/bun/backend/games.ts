// Adapted from the frozen reference; attribution and MIT terms in NOTICE.
import gameData from "../../../assets/reference-games.json";
export const normalizeGame = (value: unknown) =>
	String(value || "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
export function gameName(game: string | null): string {
	const normalized = normalizeGame(game);
	for (const [name, aliases] of gameData.games as [string, string[], string[]][]) {
		if (
			normalized === normalizeGame(name) ||
			aliases.some((alias) => normalizeGame(alias) === normalized)
		)
			return name;
	}
	return [...(game ?? "")].slice(0, 40).join("");
}
export function gameTags(game: string | null): string[] {
	if (!game) return [];
	const normalized = normalizeGame(game);
	for (const [name, aliases, tags] of gameData.games as [string, string[], string[]][]) {
		if ([name, ...aliases, ...tags].some((alias) => normalizeGame(alias) === normalized))
			return [...tags];
	}
	const tag = game.replace(/[^\p{L}\p{N}_]/gu, "");
	return tag ? [[...tag].slice(0, 30).join("")] : [];
}

export const genericTags = [...gameData.generic];
const aliases = (gameData.games as [string, string[], string[]][])
	.flatMap(([name, spellings, tags]) => spellings.map((alias) => ({ alias, name, tags })))
	.sort((a, b) => b.alias.length - a.alias.length);
export const detect = (...texts: unknown[]): [string | null, string[]] => {
	const haystack = ` ${normalizeGame(texts.map((value) => String(value || "")).join(" "))} `;
	for (const { alias, name, tags } of aliases) {
		if (haystack.includes(` ${normalizeGame(alias)} `)) return [name, [...tags]];
	}
	return [null, []];
};
