import type { Store } from "./store";
import type { ChannelProfile } from "../../shared/profiles";
import { ProviderHTTP } from "./provider-http";
import { ProviderCache } from "./provider-cache";
import {
	profileRequestSchema,
	type Profile,
	type ProfileResult,
	type Platform,
	type WatchData,
} from "../../shared/profiles";
const pages = new Set(
	"videos about clips streams live featured shorts schedule home playlists community posts vods followers following".split(
		" ",
	),
);
export const platformOf = (raw: string): Platform | "" => {
	try {
		const host = new URL(raw.includes("://") ? raw : `https://${raw}`).hostname;
		if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host))
			return "YouTube";
		if (["twitch.tv", "www.twitch.tv", "m.twitch.tv"].includes(host)) return "Twitch";
		return host === "kick.com" || host.endsWith(".kick.com") ? "Kick" : "";
	} catch {
		return "";
	}
};
export const channelLink = (raw: string): string => {
	raw = raw.trim();
	if (!raw) return raw;
	let url: URL;
	try {
		url = new URL(raw.includes("://") ? raw : `https://${raw}`);
	} catch {
		return raw;
	}
	const parts = url.pathname.split("/").filter(Boolean),
		first = parts[0] || "";
	const pageOnly =
		parts.length === 1 || (parts.length === 2 && pages.has(parts[1]!.toLowerCase()));
	const platform = platformOf(url.href);
	if (
		platform === "Kick" &&
		pageOnly &&
		/^[\w-]{2,40}$/.test(first) &&
		![
			"video",
			"videos",
			"categories",
			"category",
			"search",
			"browse",
			"following",
		].includes(first.toLowerCase())
	)
		return `https://kick.com/${first}`;
	if (
		platform === "Twitch" &&
		pageOnly &&
		/^\w{2,30}$/.test(first) &&
		!["videos", "directory", "search", "downloads", "p", "settings"].includes(
			first.toLowerCase(),
		)
	)
		return `https://www.twitch.tv/${first}`;
	if (platform === "YouTube" && url.hostname !== "youtu.be") {
		if (first.startsWith("@") && pageOnly) return `https://www.youtube.com/${first}`;
		if (
			["channel", "c", "user"].includes(first) &&
			parts[1] &&
			(parts.length === 2 || (parts.length === 3 && pages.has(parts[2]!.toLowerCase())))
		)
			return `https://www.youtube.com/${first}/${parts[1]}`;
	}
	return raw;
};
export const shortCount = (n: number): string => {
	for (const [div, suffix] of [
		[1e9, "B"],
		[1e6, "M"],
		[1e3, "K"],
	] as const)
		if (n >= div)
			return (n / div).toFixed(n / div < 100 ? 1 : 0).replace(/\.0$/, "") + suffix;
	return String(n);
};
export const meta = (html: string, prop: string): string =>
	html
		.match(
			new RegExp(
				`<meta[^>]+(?:property|name)="${prop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]+content="([^"]*)"`,
			),
		)?.[1]
		?.replaceAll("&amp;", "&") || "";
export const noDate = (title: string): string =>
	title
		.replace(
			/\s*\(live\)\s*\d{4}-\d{2}-\d{2} \d{2}:\d{2}$|\s+\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,
			"",
		)
		.trim();
const offline = (): WatchData => ({
	live: false,
	viewers: null,
	title: "",
	started: null,
	embed: "",
});
export class Profiles {
	private liveFailures = new Map<string, number>();
	private stopped = false;
	private timer: ReturnType<typeof setInterval> | undefined;
	private failed = new Map<string, number>();
	private refreshing = new Map<string, Promise<Record<string, ChannelProfile>>>();
	readonly cache: ProviderCache;
	readonly liveCache: ProviderCache;
	constructor(
		readonly http = new ProviderHTTP(),
		readonly info?: (url: string) => Promise<Record<string, unknown>>,
		readonly now = Date.now,
		readonly listingInfo?: (url: string) => Promise<Record<string, unknown>>,
	) {
		this.cache = new ProviderCache(now, 3000);
		this.liveCache = new ProviderCache(now, 5000);
	}
	async handle(raw: unknown): Promise<ProfileResult> {
		const request = profileRequestSchema.parse(raw);
		if (request.action === "videos") return this.videos(request.channel);
		if (request.action === "avatar") throw new Error("Use creator avatar handler");
		if (request.action === "refresh")
			throw new Error("Use the creator profile refresh handler");
		if (request.action === "preview") {
			const profile = await this.fetch(request.channel);
			return {
				...profile,
				pic: profile.pic ? `data:${profile.pic.type};base64,${profile.pic.data}` : "",
			};
		}
		return this.liveShared(request.channel, request.force);
	}
	async fetch(raw: string): Promise<Profile> {
		const channel = channelLink(raw);
		const platform = platformOf(channel);
		if (!platform) throw new Error("Channel links must be from YouTube, Twitch or Kick.");
		if (this.now() - (this.failed.get(channel) ?? -Infinity) < 60_000)
			throw new Error("Couldn't find that channel. Check the link.");
		return this.cache
			.shared(channel, 3600_000, async () => {
				let name = "",
					followers = "",
					picture = "";
				const slug = new URL(channel).pathname.split("/").filter(Boolean)[0] || "";
				if (platform === "Kick") {
					if (!/^[\w-]{2,40}$/.test(slug)) throw new Error("Invalid Kick channel");
					const data = await this.http.json<{
						user?: { username?: string; profile_pic?: string };
						followers_count?: number | string;
					}>(`https://kick.com/api/v2/channels/${slug}`);
					name = data.user?.username || slug;
					picture = data.user?.profile_pic || "";
					if (/^\d+$/.test(String(data.followers_count || "")))
						followers = `${shortCount(Number(data.followers_count))} followers`;
				} else {
					if (platform === "Twitch" && /^\w{2,40}$/.test(slug))
						try {
							const { user } = await this.http.gql<{
								user?: {
									displayName?: string;
									profileImageURL?: string;
									followers?: { totalCount?: number };
								};
							}>(
								"query($l:String!){user(login:$l){login displayName profileImageURL(width:300) followers{totalCount}}}",
								{ l: slug.toLowerCase() },
							);
							if (user) {
								name = user.displayName || slug;
								picture = user.profileImageURL || "";
								if (Number.isInteger(user.followers?.totalCount))
									followers = `${shortCount(user.followers!.totalCount!)} followers`;
							}
						} catch {
							/* The public page is the fallback. */
						}
					if (!name) {
						const html = await this.http.text(channel);
						name = meta(html, "og:title");
						picture = meta(html, "og:image");
						if (platform === "Twitch")
							name = name.replace(/\s*-\s*(Live on )?Twitch\s*$/, "");
						if (platform === "YouTube") {
							const count = html.match(/([\d.,]+[KMB]?) subscribers/)?.[1];
							followers = count ? `${count} subscribers` : "";
						}
					}
				}
				if (!name || ["youtube", "twitch"].includes(name.toLowerCase()))
					throw new Error("Couldn't find that channel. Check the link.");
				let pic: Profile["pic"] = null;
				try {
					if (picture) pic = await this.http.image(picture);
				} catch {
					/* Profiles work without avatars. */
				}
				return { platform, name: name.slice(0, 80), followers, pic };
			})
			.catch((error) => {
				this.failed.set(channel, this.now());
				if (this.failed.size > 3000) this.failed.delete(this.failed.keys().next().value!);
				throw error;
			});
	}
	async refresh(
		store: Store,
		creatorId: string,
		force = false,
	): Promise<Record<string, ChannelProfile>> {
		const active = this.refreshing.get(creatorId);
		if (active) {
			await active;
			if (force) return this.refresh(store, creatorId, true);
			return active;
		}
		const entity = store.entity(creatorId);
		if (!entity || entity.kind !== "creator") throw new Error("Creator not found");
		const channels = (entity.data.channels as Record<string, string>) || {};
		const old = (entity.data.profiles as Record<string, ChannelProfile>) || {};
		const now = this.now() / 1000;
		if (
			!force &&
			Object.entries(channels).every(
				([key, url]) =>
					old[key]?.channel === url &&
					now - (old[key]?.at || 0) < 86400 &&
					now - (old[key]?.live_at || 0) < 115,
			)
		)
			return structuredClone(old);
		const task = (async () => {
			const entries = await Promise.all(
				Object.entries(channels)
					.slice(0, 3)
					.map(async ([key, url]) => {
						let profile: ChannelProfile =
							old[key]?.channel === url ? { ...old[key]! } : { channel: url };
						const live = this.liveShared(url, force).catch(() => null);
						if (force || !profile.at || now - profile.at > 86400)
							try {
								const result = await this.fetch(url);
								profile = { ...profile, ...result, channel: url, at: now };
							} catch {
								/* Keep last known profile. */
							}
						const watch = await live;
						if (watch) Object.assign(profile, watch);
						profile.live_at = now;
						return [key, profile] as const;
					}),
			);
			const current = store.entity(creatorId);
			const output = Object.fromEntries(entries);
			if (
				!this.stopped &&
				current &&
				JSON.stringify(current.data.channels || {}) === JSON.stringify(channels)
			) {
				current.data.profiles = output;
				const main = platformOf(String(current.data.channel || "")).toLowerCase();
				current.data.profile = output[main] || Object.values(output)[0] || {};
				current.name = current.name.replace(/\s*-\s*(Live on )?Twitch$/, "");
				store.saveEntity(current);
			}
			return output;
		})().finally(() => this.refreshing.delete(creatorId));
		this.refreshing.set(creatorId, task);
		return task;
	}

	async liveNow(raw: string): Promise<WatchData> {
		const channel = channelLink(raw);
		const platform = platformOf(channel);
		if (!platform) return offline();
		const slug = new URL(channel).pathname.split("/").filter(Boolean)[0] || "";
		if (platform === "Kick") {
			if (!/^[\w-]{2,40}$/.test(slug)) throw new Error("Invalid Kick channel");
			const live = (
				await this.http.json<{
					livestream?: {
						start_time?: string;
						created_at?: string;
						viewer_count?: number;
						session_title?: string;
					};
				}>(`https://kick.com/api/v2/channels/${slug}`)
			).livestream;
			if (!live) return offline();
			const started = Date.parse(`${live.start_time || live.created_at}Z`) / 1000;
			return {
				live: true,
				viewers: live.viewer_count ?? null,
				title: live.session_title || "",
				started: Number.isFinite(started) ? started : null,
				embed: slug,
			};
		}
		if (platform === "YouTube") {
			const html = await this.http.text(`${channel}/live`);
			if (!html.includes('"isLiveNow":true')) return offline();
			const result: WatchData = {
				...offline(),
				live: true,
				title: meta(html, "og:title"),
				embed:
					html.match(
						/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/,
					)?.[1] || "",
			};
			try {
				const data = await this.info?.(`${channel}/live`);
				if (data)
					Object.assign(result, {
						viewers:
							typeof data.concurrent_view_count === "number"
								? data.concurrent_view_count
								: null,
						title: noDate(String(data.title || "")) || result.title,
						started: Number(data.release_timestamp || data.timestamp) || null,
						embed: String(data.id || "") || result.embed,
					});
			} catch {
				/* Keep the public page's live result. */
			}
			return result;
		}
		if (/^\w{2,40}$/.test(slug))
			try {
				const { user } = await this.http.gql<{
					user?: {
						login?: string;
						stream?: {
							title?: string;
							viewersCount?: number;
							createdAt?: string;
							type?: string;
						};
					};
				}>(
					"query($l:String!){user(login:$l){login stream{title viewersCount createdAt type}}}",
					{ l: slug.toLowerCase() },
				);
				if (!user?.stream || user.stream.type !== "live") return offline();
				const started = Date.parse(user.stream.createdAt || "") / 1000;
				return {
					live: true,
					viewers: user.stream.viewersCount ?? null,
					title: (user.stream.title || "").slice(0, 140),
					started: Number.isFinite(started) ? started : null,
					embed: (user.login || slug).toLowerCase(),
				};
			} catch {
				/* Metadata adapter is the fallback. */
			}
		try {
			const data = await this.info?.(channel);
			if (!data?.is_live) return offline();
			let title = noDate(String(data.title || ""));
			if (
				(!title ||
					title.toLowerCase() === String(data.uploader_id || "").toLowerCase()) &&
				data.description
			)
				title = String(data.description).split("\n")[0]!.slice(0, 140);
			return {
				live: true,
				viewers:
					typeof data.concurrent_view_count === "number"
						? data.concurrent_view_count
						: null,
				title,
				started: typeof data.timestamp === "number" ? data.timestamp : null,
				embed: String(data.uploader_id || slug).toLowerCase(),
			};
		} catch {
			return offline();
		}
	}
	needsRefresh(data: Record<string, unknown>): boolean {
		const profiles = (data.profiles || {}) as Record<string, ChannelProfile>;
		return Object.entries((data.channels || {}) as Record<string, string>).some(
			([key, url]) =>
				profiles[key]?.channel !== url ||
				this.now() / 1000 - (profiles[key]?.at || 0) > 86400 ||
				this.now() / 1000 - (profiles[key]?.live_at || 0) > 120,
		);
	}
	start(store: Store, every = 30_000) {
		if (this.timer) return;
		this.stopped = false;
		const tick = () => {
			if (this.stopped) return;
			for (const entity of store.entities("creator"))
				if (this.needsRefresh(entity.data))
					void this.refresh(store, entity.id).catch(() => {});
		};
		this.timer = setInterval(tick, every);
		this.timer.unref();
		tick();
	}
	stop() {
		this.stopped = true;
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
	}
	avatar(store: Store, id: string, platform = "") {
		const creator = store.entity(id);
		if (creator?.kind !== "creator") throw Error("Creator not found");
		const key = ["youtube", "twitch", "kick"].includes(platform)
			? platform
			: platformOf(String(creator.data.channel || "")).toLowerCase();
		return (
			((creator.data.profiles || {}) as Record<string, ChannelProfile>)[key]?.pic || null
		);
	}
	async videos(channel: string) {
		if (!this.listingInfo) throw Error("Video listing adapter unavailable");
		const base = channelLink(channel),
			platform = platformOf(base);
		if (!platform) throw Error("Unsupported channel");
		const url = platform === "YouTube" ? `${base}/streams` : `${base}/videos`;
		return this.cache.shared(`videos:${base}`, 120_000, async () => {
			const info = await this.listingInfo!(url);
			const entries = Array.isArray(info.entries) ? info.entries : [];
			return entries
				.slice(0, 30)
				.filter((entry): entry is Record<string, unknown> =>
					Boolean(entry && typeof entry === "object" && "id" in entry && entry.id),
				)
				.map((entry) => ({
					id: String(entry.id).slice(0, 120),
					title: String(entry.title || "").slice(0, 200),
					url:
						typeof entry.webpage_url === "string"
							? entry.webpage_url
							: typeof entry.url === "string" && entry.url.startsWith("https://")
								? entry.url
								: platform === "YouTube"
									? `https://www.youtube.com/watch?v=${encodeURIComponent(String(entry.id))}`
									: "",
					duration: Number(entry.duration) || 0,
					timestamp: Number(entry.timestamp || entry.release_timestamp) || null,
					live: !!entry.is_live,
					viewers: Number(entry.concurrent_view_count) || null,
				}));
		});
	}
	async liveShared(channel: string, force = false): Promise<WatchData> {
		const key = channelLink(channel).toLowerCase(),
			failure = this.liveFailures.get(key);
		if (force || (failure !== undefined && this.now() >= failure)) {
			this.liveCache.clear(key);
			this.liveFailures.delete(key);
		}
		return this.liveCache.shared(key, 75_000, async () => {
			try {
				const result = await this.liveNow(channel);
				this.liveFailures.delete(key);
				return result;
			} catch {
				this.liveFailures.set(key, this.now() + 45_000);
				if (this.liveFailures.size > 5000)
					this.liveFailures.delete(this.liveFailures.keys().next().value!);
				return this.liveCache.peek<WatchData>(key) || offline();
			}
		});
	}
}
