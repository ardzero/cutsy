import {
	profileRequestSchema,
	type ChannelProfile,
	type Platform,
	type Profile,
	type ProfileResult,
	type WatchData,
} from "../../shared/profiles";
import { run } from "./process";
import { ProviderCache, ProviderHTTP, providerUrl } from "./provider-http";
import type { Store } from "./store";
import type { Tools } from "./tools";

const pages = new Set(
	"videos about clips streams live featured shorts schedule home playlists community posts vods followers following".split(
		" ",
	),
);
const metadataHosts =
	"youtube.com www.youtube.com m.youtube.com youtu.be youtubei.googleapis.com www.youtube-nocookie.com gql.twitch.tv www.twitch.tv twitch.tv kick.com www.kick.com".split(
		" ",
	);

export class ProfileMetadata {
	constructor(
		readonly tools: Tools,
		readonly execute = run,
	) {}

	async read(
		url: string,
		list = false,
		signal?: AbortSignal,
	): Promise<Record<string, unknown>> {
		providerUrl(url, metadataHosts);
		const deadline = AbortSignal.timeout(30_000);
		const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
		try {
			const { stdout } = await this.execute(
				[
					this.tools.path("yt-dlp"),
					"--ignore-config",
					"--socket-timeout",
					"10",
					"--retries",
					"0",
					"--extractor-retries",
					"0",
					"--skip-download",
					"--no-check-formats",
					"--no-warnings",
					"--dump-single-json",
					...(list ? ["--flat-playlist", "--playlist-end", "30"] : ["--no-playlist"]),
					"--",
					url,
				],
				{ signal: combined, timeout: 30_000, outputLimit: 3_000_001 },
			);
			if (Buffer.byteLength(stdout) > 3_000_000)
				throw Error("Metadata response too large");
			const result = JSON.parse(stdout);
			if (!result || typeof result !== "object" || Array.isArray(result))
				throw Error("Invalid metadata");
			return result;
		} catch {
			throw new Error("Channel metadata unavailable");
		}
	}
}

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
	const parts = url.pathname.split("/").filter(Boolean);
	const first = parts[0] || "";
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

export interface KickChannel {
	followers_count?: number | string;
	user?: { username?: string; profile_pic?: string };
	offline_banner_image?: { src?: string };
	banner_image?: { url?: string };
	livestream?: {
		start_time?: string;
		created_at?: string;
		viewer_count?: number;
		session_title?: string;
		categories?: { name?: string }[];
		thumbnail?: { src?: string; url?: string };
	};
}

export const fetchKickChannel = (http: ProviderHTTP, slug: string) => {
	if (!/^[\w-]{2,40}$/.test(slug)) throw new Error("Invalid Kick channel");
	return http.json<KickChannel>(`https://kick.com/api/v2/channels/${slug}`);
};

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
		if (request.action === "avatar" || request.action === "refresh")
			throw new Error(`Use creator ${request.action} handler`);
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
				let name = "";
				let followers = "";
				let picture = "";
				const slug = new URL(channel).pathname.split("/").filter(Boolean)[0] || "";
				if (platform === "Kick") {
					const data = await fetchKickChannel(this.http, slug);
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
						} catch {}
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
				if (picture)
					try {
						pic = await this.http.image(picture);
					} catch {}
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
			return force ? this.refresh(store, creatorId, true) : active;
		}
		const entity = store.entity(creatorId);
		if (!entity || entity.kind !== "creator") throw new Error("Creator not found");
		const channels = (entity.data.channels as Record<string, string>) || {};
		const old = (entity.data.profiles as Record<string, ChannelProfile>) || {};
		const now = this.now() / 1000;
		if (
			!force &&
			Object.entries(channels).every(
				([k, url]) =>
					old[k]?.channel === url &&
					now - (old[k]?.at || 0) < 86400 &&
					now - (old[k]?.live_at || 0) < 115,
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
								profile = {
									...profile,
									...(await this.fetch(url)),
									channel: url,
									at: now,
								};
							} catch {}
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
			const live = (await fetchKickChannel(this.http, slug)).livestream;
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
			} catch {}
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
			} catch {}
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
		const now = this.now() / 1000;
		return Object.entries((data.channels || {}) as Record<string, string>).some(
			([k, url]) =>
				profiles[k]?.channel !== url ||
				now - (profiles[k]?.at || 0) > 86400 ||
				now - (profiles[k]?.live_at || 0) > 120,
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
		const base = channelLink(channel);
		const platform = platformOf(base);
		if (!platform) throw Error("Unsupported channel");
		const url = platform === "YouTube" ? `${base}/streams` : `${base}/videos`;
		return this.cache.shared(`videos:${base}`, 120_000, async () => {
			const info = await this.listingInfo!(url);
			const entries = Array.isArray(info.entries) ? info.entries : [];
			return entries
				.slice(0, 30)
				.filter((e): e is Record<string, unknown> =>
					Boolean(e && typeof e === "object" && "id" in e && e.id),
				)
				.map((e) => ({
					id: String(e.id).slice(0, 120),
					title: String(e.title || "").slice(0, 200),
					url:
						typeof e.webpage_url === "string"
							? e.webpage_url
							: typeof e.url === "string" && e.url.startsWith("https://")
								? e.url
								: platform === "YouTube"
									? `https://www.youtube.com/watch?v=${encodeURIComponent(String(e.id))}`
									: "",
					duration: Number(e.duration) || 0,
					timestamp: Number(e.timestamp || e.release_timestamp) || null,
					live: !!e.is_live,
					viewers: Number(e.concurrent_view_count) || null,
				}));
		});
	}

	async liveShared(channel: string, force = false): Promise<WatchData> {
		const key = channelLink(channel).toLowerCase();
		const failure = this.liveFailures.get(key);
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
