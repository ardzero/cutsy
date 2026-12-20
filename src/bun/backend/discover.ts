import type { Picture } from "../../shared/profiles";
import {
	discoverRequestSchema,
	type DiscoverResult,
	type DiscoveryLive,
	type DiscoveryRow,
} from "../../shared/discover";
import { artworkType } from "./artwork";
import { channelLink, fetchKickChannel, platformOf, Profiles } from "./profiles";
import { ProviderCache, pictureHosts, providerUrl } from "./provider-http";

const LANGS: Record<string, string> = {
	en: "English",
	es: "Spanish",
	pt: "Portuguese",
	de: "German",
	fr: "French",
	ru: "Russian",
	ja: "Japanese",
	ko: "Korean",
	it: "Italian",
	tr: "Turkish",
	ar: "Arabic",
	hi: "Hindi",
	any: "Any language",
};
const GROUPS = { celebs: "Streamer celebs", chatting: "Just chatting", gaming: "Gaming" };
const NOT_GAMING = new Set(
	"always on|animals, aquariums, and zoos|art|asmr|beauty & body art|co-working & studying|crypto|dj|djs|fitness & health|food & drink|irl|just chatting|makers & crafting|music|politics|pools, hot tubs, and beaches|science & technology|slots|software and game development|special events|sports|talk shows & podcasts|travel & outdoors|virtual casino|watch parties".split(
		"|",
	),
);

// Compact famous roster: "Name|group|platform:handle,..."
const FAMOUS: [string, string, Record<string, string>][] = [
	"Kai Cenat|celebs|twitch:kaicenat",
	"IShowSpeed|celebs|youtube:@IShowSpeed,twitch:ishowspeed",
	"Adin Ross|celebs|kick:adinross,twitch:adinross",
	"Marlon|celebs|twitch:marlon",
	"Fanum|celebs|twitch:fanum",
	"Duke Dennis|celebs|twitch:duke",
	"Agent 00|celebs|twitch:agent00",
	"PlaqueBoyMax|celebs|twitch:plaqueboymax",
	"Jynxzi|celebs|twitch:jynxzi",
	"Lacy|celebs|twitch:lacy",
	"Silky|celebs|twitch:silky",
	"JasonTheWeen|celebs|twitch:jasontheween",
	"RayAsianBoy|celebs|twitch:rayasianboy",
	"BruceDropEmOff|celebs|twitch:brucedropemoff",
	"DDG|celebs|twitch:ddg",
	"StableRonaldo|celebs|twitch:stableronaldo",
	"CaseOh|celebs|twitch:caseoh_",
	"N3on|celebs|kick:n3on,twitch:n3on",
	"xQc|chatting|kick:xqc,twitch:xqc",
	"HasanAbi|chatting|twitch:hasanabi",
	"Asmongold|chatting|twitch:zackrawrr",
	"Pokimane|chatting|twitch:pokimane",
	"Emiru|chatting|twitch:emiru",
	"Mizkif|chatting|twitch:mizkif",
	"Sykkuno|chatting|twitch:sykkuno",
	"ExtraEmily|chatting|twitch:extraemily",
	"Ninja|gaming|twitch:ninja",
	"Tfue|gaming|twitch:tfue",
	"shroud|gaming|twitch:shroud",
	"summit1g|gaming|twitch:summit1g",
	"TimTheTatman|gaming|twitch:timthetatman",
	"NICKMERCS|gaming|twitch:nickmercs",
	"Clix|gaming|twitch:clix",
	"Bugha|gaming|twitch:bugha",
	"TenZ|gaming|twitch:tenz",
	"Tarik|gaming|twitch:tarik",
	"Quackity|gaming|twitch:quackity",
	"moistcr1tikal|gaming|twitch:moistcr1tikal",
].map((row) => {
	const [name, group, spec] = row.split("|") as [string, string, string];
	return [
		name,
		group,
		Object.fromEntries(
			spec.split(",").map((pair) => pair.split(":") as [string, string]),
		),
	];
});

const streamFields =
	"viewersCount title language game{displayName} previewImageURL(width:440,height:248) contentClassificationLabels{id} broadcaster{login displayName profileImageURL(width:70) followers{totalCount}}";
const userFields =
	"login displayName profileImageURL(width:150) followers{totalCount} offlineImageURL bannerImageURL stream{viewersCount title game{displayName} previewImageURL(width:440,height:248) contentClassificationLabels{id}}";

const bounded = async <T>(task: Promise<T>, ms: number): Promise<T> => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			task,
			new Promise<never>((_r, reject) => {
				timer = setTimeout(() => reject(Error("Lookup timed out")), ms);
				timer.unref();
			}),
		]);
	} finally {
		if (timer) clearTimeout(timer);
	}
};

export const urlFor = (platform: string, handle: string) =>
	platform === "twitch"
		? `https://www.twitch.tv/${handle.toLowerCase()}`
		: platform === "kick"
			? `https://kick.com/${handle.toLowerCase()}`
			: `https://www.youtube.com/${handle}`;

export const picture = (url: string, width = 160): string => {
	if (!url) return "";
	if (!url.startsWith("yt:")) {
		try {
			providerUrl(url, pictureHosts);
		} catch {
			return "";
		}
	}
	return `/api/discover/img?u=${encodeURIComponent(url)}&w=${width}`;
};

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

type TwitchStreamNode = {
	viewersCount?: number;
	title?: string;
	language?: string;
	game?: { displayName?: string };
	previewImageURL?: string;
	contentClassificationLabels?: { id?: string }[];
	broadcaster?: {
		login?: string;
		displayName?: string;
		profileImageURL?: string;
		followers?: { totalCount?: number };
	};
};
type TwitchUserNode = {
	login: string;
	displayName?: string;
	profileImageURL?: string;
	offlineImageURL?: string;
	bannerImageURL?: string;
	followers?: { totalCount?: number };
	stream?: TwitchStreamNode | null;
};
type ChannelInfo = {
	followers_text?: string;
	followers: number | null;
	pic: string;
	cover: string;
	live: DiscoveryLive | null;
};

const liveRow = (stream: TwitchStreamNode, platform = "twitch"): DiscoveryLive => ({
	platform,
	viewers: stream.viewersCount || 0,
	title: (stream.title || "").slice(0, 140),
	game: stream.game?.displayName || "",
	thumb: stream.previewImageURL || "",
	gated: !!stream.contentClassificationLabels?.length,
});

const twitchUserRow = (u: TwitchUserNode): ChannelInfo => ({
	followers: u.followers?.totalCount ?? null,
	pic: u.profileImageURL || "",
	cover: u.bannerImageURL || u.offlineImageURL || "",
	live: u.stream ? liveRow(u.stream) : null,
});

const infoToRow = (
	key: string,
	name: string,
	channels: Record<string, string>,
	info: ChannelInfo,
	group = "",
): DiscoveryRow => ({
	key,
	name,
	group,
	channels,
	followers: info.followers,
	...(info.followers_text ? { followers_text: info.followers_text } : {}),
	pic: picture(info.pic),
	cover: picture(info.cover, 640),
	live: info.live ? { ...info.live, thumb: picture(info.live.thumb, 640) } : null,
});

export class Discover {
	readonly cache: ProviderCache;
	readonly images: ProviderCache;
	private raw = new Map<string, { type: string; data: string }>();
	private timer: ReturnType<typeof setInterval> | undefined;
	private stopped = false;
	private warming = false;

	constructor(
		readonly profiles = new Profiles(),
		readonly resize?: (source: Picture, width: number) => Promise<Picture>,
	) {
		this.cache = new ProviderCache(profiles.now);
		this.images = new ProviderCache(profiles.now, 600);
	}

	async handle(raw: unknown): Promise<DiscoverResult> {
		const input = discoverRequestSchema.parse(raw);
		switch (input.action) {
			case "catalog":
				return { langs: LANGS, groups: GROUPS };
			case "live":
				return this.topLive(input.lang, input.kind, input.count);
			case "famous":
				return this.famous();
			case "search":
				return this.search(input.query);
			case "image":
				return this.image(input.url, input.width);
		}
	}

	async image(url: string, width = 160) {
		width = [160, 640].includes(width) ? width : 160;
		return this.images.shared(
			`${url}:${width}`,
			url.includes("previews-ttv") ? 300_000 : 3600_000,
			async () => {
				const source = url.startsWith("yt:")
					? this.raw.get(url) || null
					: await this.profiles.http
							.get(url, { headers: { Accept: "image/*" } }, 4_000_000, pictureHosts)
							.then(({ bytes }) => ({
								type: "",
								data: Buffer.from(bytes).toString("base64"),
							}));
				if (!source) return null;
				if (this.resize) {
					try {
						return await this.resize(source, width);
					} catch {}
				}
				const bytes = Buffer.from(source.data, "base64");
				const type = artworkType(bytes);
				return bytes.length <= 600_000 && type.startsWith("image/")
					? { ...source, type }
					: null;
			},
		);
	}

	async warm(addresses: string[]) {
		if (this.warming || this.stopped) return;
		this.warming = true;
		let index = 0;
		try {
			await Promise.all(
				Array.from({ length: 6 }, async () => {
					while (index < addresses.length && !this.stopped) {
						const address = addresses[index++];
						if (!address) continue;
						try {
							const url = new URL(address, "https://local.invalid");
							const source = url.searchParams.get("u");
							if (source)
								await this.image(source, Number(url.searchParams.get("w")) || 160);
						} catch {}
					}
				}),
			);
		} finally {
			this.warming = false;
		}
	}

	start(every = 120_000) {
		if (this.timer) return;
		this.stopped = false;
		const tick = () => void this.warmUp();
		this.timer = setInterval(tick, every);
		this.timer.unref();
		tick();
	}

	stop() {
		this.stopped = true;
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
	}

	streamRow(node: TwitchStreamNode): DiscoveryRow {
		const user = node.broadcaster || {};
		const login = (user.login || "").toLowerCase();
		return {
			key: `twitch:${login}`,
			name: user.displayName || login,
			platform: "twitch",
			channels: { twitch: urlFor("twitch", login) },
			viewers: node.viewersCount || 0,
			title: (node.title || "").trim().slice(0, 140),
			game: node.game?.displayName || "",
			lang: (node.language || "").toLowerCase(),
			thumb: picture(node.previewImageURL || "", 640),
			pic: picture(user.profileImageURL || ""),
			followers: user.followers?.totalCount ?? null,
			gated: !!node.contentClassificationLabels?.length,
		};
	}

	async topLive(lang = "en", kind = "gaming", count = 24) {
		lang = Object.hasOwn(LANGS, lang) ? lang : "en";
		kind = kind === "all" ? "all" : "gaming";
		const rows = await this.cache.shared(
			`top:${lang}:${kind}`,
			120_000,
			async () => {
				const options: Record<string, unknown> = { sort: "VIEWER_COUNT" };
				if (lang !== "any") options.languages = [lang.toUpperCase()];
				let after: string | null = null;
				let out: DiscoveryRow[] = [];
				for (let i = 0; i < (kind === "gaming" ? 2 : 1); i++) {
					const result: {
						streams?: { edges?: { cursor?: string; node?: TwitchStreamNode }[] };
					} = await this.profiles.http.gql(
						`query($o:StreamOptions,$a:Cursor){streams(first:30,after:$a,options:$o){edges{cursor node{${streamFields}}}}}`,
						{ o: options, a: after },
					);
					const edges = result.streams?.edges || [];
					for (const e of edges) if (e.node) out.push(this.streamRow(e.node));
					after = edges.at(-1)?.cursor || null;
					if (!after) break;
				}
				if (kind === "gaming")
					out = out.filter((r) => r.game && !NOT_GAMING.has(r.game.toLowerCase()));
				return out;
			},
			false,
		);
		return rows.slice(0, count);
	}

	async kick(slug: string): Promise<ChannelInfo> {
		const result = await fetchKickChannel(this.profiles.http, slug);
		const live = result.livestream;
		return {
			followers: /^\d+$/.test(String(result.followers_count || ""))
				? Number(result.followers_count)
				: null,
			pic: result.user?.profile_pic || "",
			cover: result.offline_banner_image?.src || result.banner_image?.url || "",
			live: live
				? {
						platform: "kick",
						viewers: live.viewer_count || 0,
						title: (live.session_title || "").slice(0, 140),
						game: live.categories?.[0]?.name || "",
						thumb: live.thumbnail?.src || live.thumbnail?.url || "",
					}
				: null,
		};
	}

	async youtube(handle: string): Promise<ChannelInfo> {
		const result: ChannelInfo = { followers: null, pic: "", cover: "", live: null };
		const url = urlFor("youtube", handle);
		try {
			const profile = await this.profiles.fetch(url);
			result.followers_text = profile.followers || "";
			if (profile.pic) {
				this.raw.set(`yt:${handle}`, profile.pic);
				if (this.raw.size > 600) this.raw.delete(this.raw.keys().next().value!);
				result.pic = `yt:${handle}`;
			}
		} catch {}
		try {
			const watch = await this.profiles.liveShared(url);
			if (watch.live)
				result.live = {
					platform: "youtube",
					viewers: watch.viewers || 0,
					title: watch.title,
					game: "",
					thumb: "",
					embed: /^[\w-]{11}$/.test(watch.embed) ? watch.embed : "",
				};
		} catch {}
		return result;
	}

	async twitchMany(logins: string[]): Promise<Record<string, ChannelInfo>> {
		const result = await this.profiles.http.gql<{ users?: (TwitchUserNode | null)[] }>(
			`query($l:[String!]){users(logins:$l){${userFields}}}`,
			{ l: logins },
		);
		return Object.fromEntries(
			(result.users || [])
				.filter((u): u is TwitchUserNode => Boolean(u))
				.map((u) => [u.login.toLowerCase(), twitchUserRow(u)]),
		);
	}

	async famous(): Promise<DiscoveryRow[]> {
		return this.cache.shared(
			"famous",
			120_000,
			async () => {
				let twitch: Record<string, ChannelInfo> = {};
				try {
					twitch = await this.twitchMany(
						FAMOUS.flatMap(([, , c]) => (c.twitch ? [c.twitch] : [])),
					);
				} catch {}
				const info = new Map<string, ChannelInfo>(
					Object.entries(twitch).map(([k, v]) => [`twitch:${k}`, v]),
				);
				await Promise.all(
					FAMOUS.flatMap(([, , c]) =>
						Object.entries(c).filter(([p]) => p !== "twitch"),
					).map(async ([p, h]) => {
						try {
							info.set(
								`${p}:${h}`,
								await bounded(p === "kick" ? this.kick(h) : this.youtube(h), 25_000),
							);
						} catch {}
					}),
				);
				return FAMOUS.map(([name, group, channels]): DiscoveryRow => {
					const found = Object.entries(channels)
						.map(([p, h]) => info.get(`${p}:${h}`))
						.filter((i): i is ChannelInfo => !!i);
					const live0 = found
						.flatMap((i) => (i.live ? [i.live] : []))
						.sort((a, b) => b.viewers - a.viewers)[0];
					return infoToRow(
						`famous:${name.toLowerCase().replaceAll(" ", "")}`,
						name,
						Object.fromEntries(
							Object.entries(channels).map(([p, h]) => [p, urlFor(p, h)]),
						),
						{
							followers: Math.max(0, ...found.map((i) => i.followers || 0)) || null,
							followers_text: found.find((i) => i.followers_text)?.followers_text || "",
							pic: found.find((i) => i.pic)?.pic || "",
							cover: found.find((i) => i.cover)?.cover || "",
							live: live0 ?? null,
						},
						group,
					);
				}).sort(
					(a, b) =>
						Number(!a.live) - Number(!b.live) ||
						(b.live?.viewers || 0) - (a.live?.viewers || 0) ||
						(b.followers || 0) - (a.followers || 0),
				);
			},
			false,
		);
	}

	async search(query: string): Promise<DiscoveryRow[]> {
		let q = query.trim().slice(0, 300);
		const linked = platformOf(q) ? channelLink(q) : "";
		if (linked)
			q =
				new URL(linked.includes("://") ? linked : `https://${linked}`).pathname
					.split("/")
					.filter(Boolean)
					.at(-1) || "";
		q = q.slice(0, 60);
		const sq = squash(q);
		if (sq.length < 2) return [];
		return this.cache.shared(`s:${(linked || q).toLowerCase()}`, 300_000, async () => {
			const output: DiscoveryRow[] = [];
			const urls = new Set<string>();
			const add = (row: DiscoveryRow) => {
				if (Object.values(row.channels).some((u) => urls.has(u))) return;
				Object.values(row.channels).forEach((u) => urls.add(u));
				output.push(row);
			};
			try {
				for (const row of await this.famous())
					if (
						squash(row.name).includes(sq) ||
						Object.values(row.channels).some((u) =>
							squash(u.split("/").at(-1) || "").includes(sq),
						)
					)
						add(row);
			} catch {}
			const kickTask = /^[a-z0-9_]{3,25}$/.test(sq)
				? this.kick(sq).catch(() => null)
				: Promise.resolve(null);
			let items: TwitchUserNode[] = [];
			try {
				const result = await this.profiles.http.gql<{
					searchFor?: { users?: { items?: TwitchUserNode[] } };
				}>(
					`query($s:String!){searchFor(userQuery:$s,platform:"web",target:{index:USER}){users{items{${userFields}}}}}`,
					{ s: q },
				);
				items = result.searchFor?.users?.items || [];
			} catch {}
			items
				.slice(0, 20)
				.filter((u) => (u.followers?.totalCount || 0) >= 500 || u.stream)
				.map((u) =>
					infoToRow(
						`twitch:${u.login.toLowerCase()}`,
						u.displayName || u.login,
						{ twitch: urlFor("twitch", u.login) },
						twitchUserRow(u),
					),
				)
				.sort((a, b) => (b.followers || 0) - (a.followers || 0))
				.slice(0, 6)
				.forEach(add);
			if (/^[a-z0-9_]{3,25}$/.test(sq))
				try {
					const k = await bounded(kickTask, 3000);
					if (k && ((k.followers || 0) >= 1000 || k.live))
						add(infoToRow(`kick:${sq}`, sq, { kick: urlFor("kick", sq) }, k));
				} catch {}
			if (linked && platformOf(linked) === "YouTube")
				try {
					const p = await this.profiles.fetch(linked);
					const watch = await this.profiles.liveShared(linked);
					add({
						key: `youtube:${q}`,
						name: p.name,
						channels: { youtube: linked },
						followers: null,
						followers_text: p.followers,
						pic: p.pic ? `data:${p.pic.type};base64,${p.pic.data}` : "",
						live: watch.live
							? {
									platform: "youtube",
									viewers: watch.viewers || 0,
									title: watch.title,
									game: "",
									thumb: "",
									embed: watch.embed,
								}
							: null,
					});
				} catch {}
			return output.slice(0, 9);
		});
	}

	async warmUp() {
		const results = await Promise.allSettled([this.famous(), this.topLive()]);
		await this.warm(
			results.flatMap((r) =>
				r.status === "fulfilled"
					? r.value.flatMap((row) => [
							row.pic,
							row.cover || "",
							row.thumb || "",
							row.live?.thumb || "",
						])
					: [],
			),
		);
	}
}
