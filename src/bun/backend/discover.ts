const bounded = async <T>(task: Promise<T>, ms: number): Promise<T> => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			task,
			new Promise<never>((_resolve, reject) => {
				timer = setTimeout(() => reject(Error("Lookup timed out")), ms);
				timer.unref();
			}),
		]);
	} finally {
		if (timer) clearTimeout(timer);
	}
};
import data from "./discovery-data.json";
import type { Picture } from "../../shared/profiles";
import { channelLink, platformOf, Profiles } from "./profiles";
import { ProviderCache } from "./provider-cache";
import { pictureHosts, providerUrl } from "./provider-http";
import {
	discoverRequestSchema,
	type DiscoverResult,
	type DiscoveryRow,
	type DiscoveryLive,
} from "../../shared/discover";
const streamFields =
	"viewersCount title language game{displayName} previewImageURL(width:440,height:248) contentClassificationLabels{id} broadcaster{login displayName profileImageURL(width:70) followers{totalCount}}";
const userFields =
	"login displayName profileImageURL(width:150) followers{totalCount} offlineImageURL bannerImageURL stream{viewersCount title game{displayName} previewImageURL(width:440,height:248) contentClassificationLabels{id}}";
export const urlFor = (platform: string, handle: string) =>
	platform === "twitch"
		? `https://www.twitch.tv/${handle.toLowerCase()}`
		: platform === "kick"
			? `https://kick.com/${handle.toLowerCase()}`
			: `https://www.youtube.com/${handle}`;
export const picture = (url: string, width = 160): string => {
	if (url.startsWith("yt:"))
		return `/api/discover/img?u=${encodeURIComponent(url)}&w=${width}`;
	try {
		providerUrl(url, pictureHosts);
		return `/api/discover/img?u=${encodeURIComponent(url)}&w=${width}`;
	} catch {
		return "";
	}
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

const liveRow = (stream: TwitchStreamNode, platform = "twitch"): DiscoveryLive => ({
	platform,
	viewers: stream.viewersCount || 0,
	title: (stream.title || "").slice(0, 140),
	game: stream.game?.displayName || "",
	thumb: stream.previewImageURL || "",
	gated: !!stream.contentClassificationLabels?.length,
});
type ChannelInfo = {
	followers_text?: string;
	followers: number | null;
	pic: string;
	cover: string;
	live: DiscoveryLive | null;
};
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
				return { langs: data.LANGS, groups: data.GROUPS };
			case "live":
				return this.topLive(input.lang, input.kind, input.count);
			case "games":
				return this.gameLive(input.games, input.count);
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
				if (this.resize)
					try {
						return await this.resize(source, width);
					} catch {}
				const { artworkType } = await import("./artwork");
				const bytes = Buffer.from(source.data, "base64"),
					type = artworkType(bytes);
				return bytes.length <= 600000 && type.startsWith("image/")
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
		const user = node.broadcaster || {},
			login = (user.login || "").toLowerCase();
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
		lang = Object.hasOwn(data.LANGS, lang) ? lang : "en";
		kind = kind === "all" ? "all" : "gaming";
		const rows = await this.cache.shared(
			`top:${lang}:${kind}`,
			120_000,
			async () => {
				const options: Record<string, unknown> = { sort: "VIEWER_COUNT" };
				if (lang !== "any") options.languages = [lang.toUpperCase()];
				let after: string | null = null;
				let rows: DiscoveryRow[] = [];
				for (let i = 0; i < (kind === "gaming" ? 2 : 1); i++) {
					const result: {
						streams?: { edges?: { cursor?: string; node?: TwitchStreamNode }[] };
					} = await this.profiles.http.gql(
						`query($o:StreamOptions,$a:Cursor){streams(first:30,after:$a,options:$o){edges{cursor node{${streamFields}}}}}`,
						{ o: options, a: after },
					);
					const edges = result.streams?.edges || [];
					rows.push(
						...edges
							.filter((e): e is { cursor?: string; node: TwitchStreamNode } =>
								Boolean(e.node),
							)
							.map((e) => this.streamRow(e.node)),
					);
					after = edges.at(-1)?.cursor || null;
					if (!after) break;
				}
				if (kind === "gaming")
					rows = rows.filter(
						(r) => r.game && !data.NOT_GAMING.includes(r.game.toLowerCase()),
					);
				return rows;
			},
			false,
		);
		return rows.slice(0, count);
	}
	async gameLive(games = ["Grand Theft Auto VI", "Grand Theft Auto V"], count = 30) {
		const rows = await this.cache.shared(
			`game:${games.join("|")}`,
			120_000,
			async () => {
				const found: DiscoveryRow[] = [];
				for (const name of games) {
					const result = await this.profiles.http.gql<{
						game?: { streams?: { edges?: { node?: TwitchStreamNode }[] } };
					}>(
						`query($n:String!){game(name:$n){streams(first:30){edges{node{${streamFields}}}}}}`,
						{ n: name },
					);
					found.push(
						...(result.game?.streams?.edges || [])
							.filter((e): e is { node: TwitchStreamNode } => Boolean(e.node))
							.map((e) => this.streamRow(e.node)),
					);
				}
				const seen = new Set<string>();
				return found
					.sort((a, b) => (b.viewers || 0) - (a.viewers || 0))
					.filter((row) => {
						if (seen.has(row.key)) return false;
						seen.add(row.key);
						return true;
					});
			},
			false,
		);
		return rows.slice(0, count);
	}
	async kick(slug: string): Promise<ChannelInfo> {
		if (!/^[a-z0-9_-]{2,40}$/i.test(slug)) throw new Error("Invalid Kick channel");
		const result = await this.profiles.http.json<{
				followers_count?: number | string;
				user?: { profile_pic?: string };
				offline_banner_image?: { src?: string };
				banner_image?: { url?: string };
				livestream?: {
					viewer_count?: number;
					session_title?: string;
					categories?: { name?: string }[];
					thumbnail?: { src?: string; url?: string };
				};
			}>(`https://kick.com/api/v2/channels/${slug}`),
			live = result.livestream;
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
				.filter((user): user is TwitchUserNode => Boolean(user))
				.map((user) => [
					user.login.toLowerCase(),
					{
						followers: user.followers?.totalCount ?? null,
						pic: user.profileImageURL || "",
						cover: user.bannerImageURL || user.offlineImageURL || "",
						live: user.stream ? liveRow(user.stream) : null,
					},
				]),
		);
	}
	async famous(): Promise<DiscoveryRow[]> {
		return this.cache.shared(
			"famous",
			120_000,
			async () => {
				const famous = data.FAMOUS as [string, string, Record<string, string>][];
				let twitch: Record<string, ChannelInfo> = {};
				try {
					twitch = await this.twitchMany(
						famous.flatMap(([, , channels]) =>
							channels.twitch ? [channels.twitch] : [],
						),
					);
				} catch {}
				const info = new Map<string, ChannelInfo>(
					Object.entries(twitch).map(([login, value]) => [`twitch:${login}`, value]),
				);
				const other = famous.flatMap(([, , channels]) =>
					Object.entries(channels).filter(([platform]) => platform !== "twitch"),
				);
				await Promise.all(
					other.map(async ([platform, handle]) => {
						try {
							info.set(
								`${platform}:${handle}`,
								await bounded(
									platform === "kick" ? this.kick(handle) : this.youtube(handle),
									25_000,
								),
							);
						} catch {}
					}),
				);
				return famous
					.map(([name, group, channels]): DiscoveryRow => {
						const found = Object.entries(channels)
							.map(([p, h]) => info.get(`${p}:${h}`))
							.filter((i): i is ChannelInfo => !!i);
						const lives = found
							.flatMap((i) => (i.live ? [i.live] : []))
							.sort((a, b) => b.viewers - a.viewers);
						const live = lives[0]
							? { ...lives[0], thumb: picture(lives[0].thumb, 640) }
							: null;
						return {
							key: `famous:${name.toLowerCase().replaceAll(" ", "")}`,
							name,
							group,
							channels: Object.fromEntries(
								Object.entries(channels).map(([p, h]) => [p, urlFor(p, h)]),
							),
							followers: Math.max(0, ...found.map((i) => i.followers || 0)) || null,
							followers_text: found.find((i) => i.followers_text)?.followers_text || "",
							pic: picture(found.find((i) => i.pic)?.pic || ""),
							cover: picture(found.find((i) => i.cover)?.cover || "", 640),
							live,
						};
					})
					.sort(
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
		if (linked) {
			const url = new URL(linked.includes("://") ? linked : `https://${linked}`);
			q = url.pathname.split("/").filter(Boolean).at(-1) || "";
		}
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
			const rows = items
				.slice(0, 20)
				.filter((u) => (u.followers?.totalCount || 0) >= 500 || u.stream)
				.map((u): DiscoveryRow => ({
					key: `twitch:${u.login.toLowerCase()}`,
					name: u.displayName || u.login,
					group: "",
					channels: { twitch: urlFor("twitch", u.login) },
					followers: u.followers?.totalCount || 0,
					pic: picture(u.profileImageURL || ""),
					cover: picture(u.bannerImageURL || u.offlineImageURL || "", 640),
					live: u.stream
						? {
								...liveRow(u.stream),
								thumb: picture(u.stream.previewImageURL || "", 640),
							}
						: null,
				}));
			rows
				.sort((a, b) => (b.followers || 0) - (a.followers || 0))
				.slice(0, 6)
				.forEach(add);
			if (/^[a-z0-9_]{3,25}$/.test(sq))
				try {
					const k = await bounded(kickTask, 3000);
					if (k && ((k.followers || 0) >= 1000 || k.live))
						add({
							key: `kick:${sq}`,
							name: sq,
							group: "",
							channels: { kick: urlFor("kick", sq) },
							followers: k.followers,
							pic: picture(k.pic),
							cover: picture(k.cover, 640),
							live: k.live ? { ...k.live, thumb: picture(k.live.thumb, 640) } : null,
						});
				} catch {}
			if (linked && platformOf(linked) === "YouTube")
				try {
					const p = await this.profiles.fetch(linked),
						watch = await this.profiles.liveShared(linked);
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
		const addresses = results.flatMap((r) =>
			r.status === "fulfilled"
				? r.value.flatMap((row) => [
						row.pic,
						row.cover || "",
						row.thumb || "",
						row.live?.thumb || "",
					])
				: [],
		);
		await this.warm(addresses);
	}
}
