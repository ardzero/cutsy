export const normalizeGame = (value: unknown) =>
	String(value || "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

// Compact game catalog: "Name|alias,...|Tag,..."
const GAMES = [
	"Grand Theft Auto VI|grand theft auto vi,grand theft auto 6,gta vi,gta 6,gta6|GTA6,GTA6Game,ViceCity,RockstarGames,GTA6Launch",
	"Grand Theft Auto V|grand theft auto v,grand theft auto 5,gta online,gta v,gta 5,gta5,gtav|GTA5,GTAOnline,RockstarGames,GTA5RP",
	"Grand Theft Auto IV|grand theft auto iv,gta 4,gta4|GTA4,RockstarGames",
	"Fortnite|fortnite|Fortnite,FortniteOG,BattleRoyale",
	"Minecraft|minecraft|Minecraft,MinecraftGame",
	"Valorant|valorant|Valorant,ValRadiant",
	"League of Legends|league of legends,league of legend|LeagueOfLegends,LoL,RiotGames",
	"Counter-Strike|counter-strike,counter strike,cs2,csgo|CS2,CounterStrike,Esports",
	"Elden Ring|elden ring|EldenRing,SoulsLike,FromSoftware",
	"Palworld|palworld|Palworld,Survival",
	"Call of Duty|call of duty,warzone|CallOfDuty,Warzone,COD",
	"Helldivers 2|helldivers 2,helldivers2|Helldivers2,StarshipTroopers,CoOp",
	"Cyberpunk 2077|cyberpunk 2077,cyberpunk|Cyberpunk2077,NightCity",
	"Starfield|starfield|Starfield,Bethesda",
	"Black Myth Wukong|black myth,wukong|BlackMythWukong,ActionRPG",
	"Marvel Rivals|marvel rivals|MarvelRivals,Heroes",
	"Overwatch 2|overwatch 2,overwatch|Overwatch2,OW2,Blizzard",
	"ARK|ark: survival,ark survival|ARK,Survival",
	"Dead by Daylight|dead by daylight|DeadByDaylight,Asymmetric",
	"Rocket League|rocket league|RocketLeague,CarSports",
	"Apex Legends|apex legends|ApexLegends,EApex",
	"PUBG|pubg,playerunknown|PUBG,BattleRoyale",
	"Grand Theft Auto: San Andreas|grand theft auto san andreas,gta sa|GTA,SanAndreas",
].map((row) => {
	const [name, spellings, tags] = row.split("|") as [string, string, string];
	return [name, spellings.split(","), tags.split(",")] as const;
});

const entries = GAMES.map(([name, spellings, tags]) => ({
	name,
	tags,
	normName: normalizeGame(name),
	normAliases: spellings.map(normalizeGame),
	normAll: new Set([name, ...spellings, ...tags].map(normalizeGame)),
}));

const byAlias = entries
	.flatMap((e) => e.normAliases.map((alias) => ({ alias, name: e.name, tags: e.tags })))
	.sort((a, b) => b.alias.length - a.alias.length);

export const gameName = (game: string | null) => {
	const normalized = normalizeGame(game);
	const hit = entries.find(
		(e) => e.normName === normalized || e.normAliases.includes(normalized),
	);
	return hit ? hit.name : [...(game ?? "")].slice(0, 40).join("");
};

export const gameTags = (game: string | null): string[] => {
	if (!game) return [];
	const normalized = normalizeGame(game);
	const hit = entries.find((e) => e.normAll.has(normalized));
	if (hit) return [...hit.tags];
	const tag = game.replace(/[^\p{L}\p{N}_]/gu, "");
	return tag ? [[...tag].slice(0, 30).join("")] : [];
};

export const detect = (...texts: unknown[]): [string | null, string[]] => {
	const haystack = ` ${normalizeGame(texts.map((v) => String(v || "")).join(" "))} `;
	for (const { alias, name, tags } of byAlias) {
		if (haystack.includes(` ${alias} `)) return [name, [...tags]];
	}
	return [null, []];
};
