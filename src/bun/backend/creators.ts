import { randomBytes } from "node:crypto";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
	cleanDescription as sharedCleanDescription,
	cleanHook as sharedCleanHook,
} from "../../shared/clip-text";
import {
	creatorRequestSchema,
	type CampaignRecord,
	type CreatorRecord,
	type CreatorResult,
} from "../../shared/creators";
import { CAP_LANGS, LAYOUT_NAMES, cleanBox } from "../../shared/templates";
import { Artwork, artworkType } from "./artwork";
import { CreatorCamera } from "./camera";
import type { Campaigns } from "./campaigns";
import { type Profiles, channelLink, platformOf } from "./profiles";
import { providerUrl } from "./provider-http";
import type { Store } from "./store";
import { Templates } from "./templates";
import type { Tools } from "./tools";

export const CREATOR_DEFAULTS = {
	name: "",
	channel: "",
	style: "bounce",
	layout: "blur",
	captions: true,
	min_len: 15,
	max_len: 60,
	max_clips: 6,
	min_score: 80,
	auto_watch: false,
	buffer_min: 20,
	live_per_hour: 4,
	ai_every_min: 3,
	ai_only_on_spike: true,
	auto_jump_pct: 60,
	decide_mode: "both",
	must_clip_min: 0,
	min_gap_min: 2,
	game: "",
	hook_text: "",
	description_text: "",
	trigger_words: "clip that, clip it",
	autopost: false,
	accounts: [] as string[],
	post_min_score: 75,
	post_gap_min: 45,
	daily_cap: 6,
	privacy: "public",
	post_footer: "",
	rate_per_1k: 0,
	channels: {} as Record<string, string>,
	lang: "en",
	campaigns: [] as unknown[],
	campaign_keys: [] as string[],
	campaign_use: "",
	campaign_name: "",
	campaign_url: "",
	template: "",
	cam: null as unknown,
	cam_auto: false,
	cam_none: false,
	cap_lang: "",
	quality: 720,
};

const RULE_NUM: Record<string, [number, number]> = {
	min_len: [5, 120],
	max_len: [10, 180],
	max_clips: [1, 20],
	live_per_hour: [1, 60],
	min_score: [0, 100],
};

const NUMERIC: Record<string, [number, number]> = {
	...RULE_NUM,
	buffer_min: [5, 120],
	ai_every_min: [1, 30],
	auto_jump_pct: [20, 300],
	must_clip_min: [0, 240],
	min_gap_min: [0, 60],
	post_min_score: [0, 100],
	post_gap_min: [5, 1440],
	daily_cap: [1, 50],
};

const PLATFORMS = new Set(["youtube", "twitch", "kick"]);
const STYLES = new Set(["bounce", "clean", "hype"]);
const LOGO_POS = new Set(["tl", "tc", "tr", "bl", "bc", "br", "full"]);
const LOGO_SIZE = new Set(["s", "m", "l"]);
const BOOL_KEYS = new Set([
	"auto_watch",
	"autopost",
	"ai_only_on_spike",
	"cam_auto",
	"cam_none",
]);
const PRIVACY = new Set(["public", "unlisted", "private"]);
const EDITABLE_CAMPAIGN = new Set(
	"name url rate brief hashtags overlay_text logo_pos logo_size color ready".split(" "),
);
const LOGO_RE = /^logo[\w-]{0,20}\.(png|jpg|jpeg|webp|gif|mp4|mov|webm)$/i;
const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const LOGO_EXT: Record<string, string> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
	"image/gif": "gif",
	"video/mp4": "mp4",
	"video/quicktime": "mov",
	"video/webm": "webm",
};

const record = (v: unknown): Record<string, unknown> =>
	v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const clampInt = (v: unknown, lo: number, hi: number, fallback: number) =>
	Number.isFinite(Number(v))
		? Math.max(lo, Math.min(hi, Math.trunc(Number(v))))
		: fallback;
const pickIn = (v: unknown, allowed: Set<string>, fallback: string) =>
	typeof v === "string" && allowed.has(v) ? v : fallback;
const matchStr = (v: unknown, re: RegExp) =>
	typeof v === "string" && re.test(v) ? v : "";

export const tagList = (text: string) => {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const token of text.split(/[\s,]+/)) {
		const clean = [...token.replace(/[^\p{L}\p{N}_]/gu, "")].slice(0, 30).join("");
		const lower = clean.toLowerCase();
		if (clean && !seen.has(lower)) {
			seen.add(lower);
			out.push(clean);
			if (out.length === 12) break;
		}
	}
	return out;
};

export const briefTags = (text: string) =>
	tagList(
		[...text.matchAll(/(?<![\p{L}\p{N}_&/])#([A-Za-z0-9_]{2,30})/gu)]
			.map((m) => m[1])
			.join(" "),
	).filter((t) => !/^\d+$/.test(t));

export const cleanHook = (value: unknown) => sharedCleanHook(String(value || ""));
export const cleanDescription = (value: unknown) =>
	sharedCleanDescription(String(value || ""));

export const campaignRules = (
	raw: unknown,
	base: Record<string, unknown> = CREATOR_DEFAULTS,
): Record<string, unknown> => {
	const r = record(raw);
	const out: Record<string, unknown> = {};
	for (const [k, [lo, hi]] of Object.entries(RULE_NUM))
		out[k] = clampInt(
			r[k] ?? base[k],
			lo,
			hi,
			Number(CREATOR_DEFAULTS[k as keyof typeof CREATOR_DEFAULTS]),
		);
	out.style = pickIn(r.style, STYLES, pickIn(base.style, STYLES, "bounce"));
	const layouts = new Set(Object.keys(LAYOUT_NAMES));
	out.layout = pickIn(r.layout, layouts, pickIn(base.layout, layouts, "blur"));
	out.focus = String(r.focus || "")
		// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
		.replace(/[\x00-\x1f\x7f<>{}]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 300);
	if (Number(out.min_len) >= Number(out.max_len))
		out.min_len = Math.max(5, Number(out.max_len) - 5);
	return out;
};

export const cleanCampaign = (
	raw: unknown,
	base: Record<string, unknown> = CREATOR_DEFAULTS,
): CampaignRecord => {
	const e = record(raw);
	const name = String(e.name || "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 80);
	if (!name) throw Error("Give the campaign a name.");
	const brief = String(e.brief || "")
		.trim()
		.slice(0, 4000);
	const a = record(e.autopost);
	const accounts = Array.isArray(a.accounts)
		? a.accounts.slice(0, 20).map(String).filter(Boolean)
		: [];
	const rate = Number(e.rate || 0);
	const rawTags = e.hashtags ?? e.tags;
	return {
		key: matchStr(e.key, /^[a-z0-9]{8}$/) || randomBytes(4).toString("hex"),
		id: matchStr(e.id, UUID_RE),
		name,
		url: matchStr(e.url, /^https:\/\/\S{4,296}$/),
		rate: Number.isFinite(rate)
			? Math.round(Math.max(0, Math.min(1000, rate)) * 100) / 100
			: 0,
		brief,
		thumb: matchStr(e.thumb, /^\/api\/discover\/img\?u=[\w%.-]{1,400}&w=\d{2,4}$/),
		hashtags:
			rawTags == null
				? briefTags(brief)
				: tagList(Array.isArray(rawTags) ? rawTags.join(" ") : String(rawTags)),
		color: clampInt(e.color ?? -1, -1, 5, -1),
		logo: matchStr(e.logo, LOGO_RE),
		logo_pos: pickIn(e.logo_pos, LOGO_POS, "tl"),
		logo_size: pickIn(e.logo_size, LOGO_SIZE, "m"),
		overlay_text: String(e.overlay_text || "")
			// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
			.replace(/[\x00-\x1f{}\\]+/g, " ")
			.trim()
			.slice(0, 60),
		rules: campaignRules(e.rules, base),
		autopost: {
			on: !!a.on && !!accounts.length,
			accounts,
			min_score: clampInt(a.min_score ?? 70, 0, 100, 70),
			gap_min: clampInt(a.gap_min ?? 300, 0, 10080, 300),
			cap: clampInt(a.cap ?? 6, 1, 50, 6),
		},
		ready: e.ready === undefined ? true : !!e.ready,
	};
};

export type CreatorChange = {
	creatorId: string;
	revision: string;
	checkLive: boolean;
	settingsChanged: boolean;
	deleted: boolean;
};

export class CreatorSignals {
	constructor(readonly store: Store) {}

	publish(creatorId: string, checkLive = false, deleted = false) {
		const old = this.store.get<CreatorChange | null>(
			`internal.creatorChange.${creatorId}`,
			null,
		);
		const change: CreatorChange = {
			creatorId,
			revision: crypto.randomUUID(),
			checkLive: checkLive || !!old?.checkLive,
			settingsChanged: true,
			deleted,
		};
		this.store.set(`internal.creatorChange.${creatorId}`, change);
		return change;
	}

	pending(): CreatorChange[] {
		return this.store.db
			.query<{ value: string }, []>(
				"SELECT value FROM settings WHERE key LIKE 'internal.creatorChange.%'",
			)
			.all()
			.map((row) => JSON.parse(row.value));
	}

	acknowledge(change: CreatorChange) {
		this.store.db.transaction(() => {
			const key = `internal.creatorChange.${change.creatorId}`;
			const current = this.store.get<CreatorChange | null>(key, null);
			if (current?.revision === change.revision)
				this.store.db.query("DELETE FROM settings WHERE key=?").run(key);
		})();
	}
}

export class Creators {
	readonly templates: Templates;

	constructor(
		readonly store: Store,
		readonly tools?: Tools,
		readonly artwork = tools ? new Artwork(tools) : undefined,
	) {
		this.templates = new Templates(store);
	}

	private write(c: CreatorRecord) {
		this.store.saveEntity({
			id: c.id,
			kind: "creator",
			name: c.name,
			data: structuredClone(c),
			updatedAt: Date.now(),
		});
		return structuredClone(c);
	}

	library(): CampaignRecord[] {
		return this.store
			.entities("campaign")
			.filter((e) => e.data.key)
			.map((e) => cleanCampaign(e.data));
	}

	private saveCampaign(e: CampaignRecord) {
		if (Number(e.color) < 0) {
			const lib = this.library();
			const used = new Set(lib.map((item) => item.color));
			e.color = [0, 1, 2, 3, 4, 5].find((n) => !used.has(n)) ?? lib.length % 6;
		}
		this.store.saveEntity({
			id: `campaign-${e.key}`,
			kind: "campaign",
			name: e.name,
			data: e,
			updatedAt: Date.now(),
		});
		return e;
	}

	campaign(key: string) {
		return this.library().find((e) => e.key === key);
	}

	private fix(
		raw: Record<string, unknown>,
		campaignsByKey?: Map<string, CampaignRecord>,
	): CreatorRecord {
		const c = {
			...structuredClone(CREATOR_DEFAULTS),
			id: String(raw.id || ""),
			...raw,
		} as CreatorRecord;
		const channels: Record<string, string> = {};
		for (const [p, u] of Object.entries(record(c.channels)))
			if (PLATFORMS.has(p) && u) channels[p] = channelLink(String(u));
		c.channel = channelLink(String(c.channel || ""));
		const p = platformOf(c.channel).toLowerCase();
		if (p && c.channel && !Object.values(channels).includes(c.channel))
			channels[p] ??= c.channel;
		c.channels = channels;
		if (!Object.values(channels).includes(c.channel))
			c.channel = channels.youtube || channels.twitch || channels.kick || "";
		if (!c.ai_every_min) c.ai_every_min = 3;
		const lookup = (key: string) =>
			campaignsByKey ? campaignsByKey.get(key) : this.campaign(key);
		c.campaign_keys = Array.isArray(c.campaign_keys)
			? c.campaign_keys.filter((k) => typeof k === "string" && !!lookup(k)).slice(0, 10)
			: [];
		const main = lookup(String(c.campaign_use || ""));
		if (!main?.ready) c.campaign_use = "";
		if (c.campaign_use && !c.campaign_keys.includes(c.campaign_use))
			c.campaign_keys.unshift(c.campaign_use);
		c.campaign_name = main?.ready ? main.name : "";
		c.campaign_url = main?.ready ? main.url : "";
		if (main?.ready) c.rate_per_1k = main.rate;
		return c;
	}

	all(): CreatorRecord[] {
		const byKey = new Map(this.library().map((c) => [c.key, c]));
		return this.store
			.entities("creator")
			.map((e) => this.fix({ ...e.data, id: e.id, name: e.name }, byKey));
	}

	get(id: string): CreatorRecord | null {
		const e = this.store.entity(id);
		return e?.kind === "creator" ? this.fix({ ...e.data, id: e.id, name: e.name }) : null;
	}

	private clean(raw: Record<string, unknown>): Record<string, unknown> {
		const out: Record<string, unknown> = {};
		const custom: Record<string, (v: unknown) => unknown> = {
			channels: (v) =>
				Object.fromEntries(
					Object.entries(record(v))
						.filter(([p, u]) => PLATFORMS.has(p) && u)
						.map(([p, u]) => [p, channelLink(String(u).trim().slice(0, 300))]),
				),
			channel: (v) => channelLink(String(v).trim().slice(0, 300)),
			hook_text: cleanHook,
			description_text: cleanDescription,
			template: (v) => {
				const id = String(v).slice(0, 12);
				if (id && !this.templates.get(id))
					throw Error("That style isn't there any more. Pick another one.");
				return id;
			},
			cam: (v) => (v === null ? null : cleanBox(v)),
			quality: (v) => (String(v) === "1080" ? 1080 : 720),
			accounts: (v) => (Array.isArray(v) ? v.slice(0, 20).map(String) : []),
			campaign_keys: (v) => (Array.isArray(v) ? v.slice(0, 10).map(String) : []),
			rate_per_1k: (v) => Math.max(0, Math.min(1000, Number(v) || 0)),
			decide_mode: (v) => (v === "either" ? "either" : "both"),
			privacy: (v) => pickIn(v, PRIVACY, "public"),
			lang: (v) => (v === "ar" ? "ar" : "en"),
			cap_lang: (v) => (Object.hasOwn(CAP_LANGS, String(v)) ? v : ""),
		};
		for (const [key, value] of Object.entries(raw)) {
			if (
				!Object.hasOwn(CREATOR_DEFAULTS, key) ||
				key === "campaigns" ||
				key === "campaign_name" ||
				key === "campaign_url"
			)
				continue;
			if (key === "captions") {
				if (typeof value !== "boolean") throw Error("Captions must be on or off.");
				out[key] = value;
				continue;
			}
			if (value == null && key !== "cam") continue;
			const bounds = NUMERIC[key];
			if (bounds) {
				if (
					(typeof value === "string" && !value.trim()) ||
					!Number.isFinite(Number(value))
				)
					throw Error(`Invalid ${key}`);
				out[key] = clampInt(value, bounds[0], bounds[1], 0);
			} else if (BOOL_KEYS.has(key)) out[key] = !!value;
			else
				out[key] = custom[key] ? custom[key](value) : String(value).trim().slice(0, 300);
		}
		for (const [platform, channel] of Object.entries(record(out.channels))) {
			if (platformOf(String(channel)).toLowerCase() !== platform)
				throw Error(`That link isn't a ${platform} channel.`);
			providerUrl(String(channel));
		}
		if (out.channel) {
			if (!platformOf(String(out.channel)))
				throw Error("Channel links must be from YouTube, Twitch or Kick.");
			providerUrl(String(out.channel));
		}
		return out;
	}

	create(raw: Record<string, unknown>) {
		const data = this.clean(raw);
		const name = String(data.name || "");
		if (!name) throw Error("Give the creator a name.");
		const slug =
			name
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-|-$/g, "")
				.slice(0, 40) || "creator";
		let id = slug;
		let n = 2;
		while (this.store.entity(id)) id = `${slug}-${n++}`;
		const c = this.fix({
			...data,
			id,
			name,
			created: Date.now() / 1000,
			creator_v: 1,
			must_clip_v: 1,
		});
		this.write(c);
		this.log(id, `Workspace created for ${name}`);
		return c;
	}

	update(id: string, raw: Record<string, unknown>) {
		const old = this.get(id);
		if (!old) throw Error("Creator not found");
		const data = this.clean(raw);
		if (
			data.channels &&
			!Object.values(record(data.channels)).includes(old.channel) &&
			!data.channel
		)
			old.channel = "";
		if (data.channel && !data.channels)
			data.channels = {
				...old.channels,
				[platformOf(String(data.channel)).toLowerCase()]: data.channel,
			};
		const c = this.fix({ ...old, ...data });
		if (Number(c.min_len) >= Number(c.max_len))
			throw Error("Shortest clip must be shorter than longest clip.");
		return this.write(c);
	}

	settingsFor(id: string, key = "") {
		const c = this.get(id);
		if (!c) throw Error("Creator not found");
		const campaign = this.campaign(key);
		const picked = this.templates.pick(null, c as { template?: string });
		return {
			...c,
			...campaign?.rules,
			template: picked.id,
			look: picked.look,
			layout: picked.look.layout,
		};
	}

	withTags(tags: string[], key = "") {
		const mine = this.campaign(key)?.hashtags || [];
		return [
			...mine,
			...tags.filter(
				(t) => !mine.some((m) => m.toLowerCase() === String(t).toLowerCase()),
			),
		].slice(0, 12);
	}

	private safeLogoFile(filename: string) {
		if (!LOGO_RE.test(filename)) return null;
		const dir = this.logoDirectory();
		const path = join(dir, filename);
		return existsSync(path) &&
			!lstatSync(path).isSymbolicLink() &&
			lstatSync(path).isFile() &&
			realpathSync(path) === join(realpathSync(dir), filename)
			? path
			: null;
	}

	logoPath(key: string) {
		return this.safeLogoFile(String(this.campaign(key)?.logo || ""));
	}

	clipExtras(key = "") {
		const e = this.campaign(key);
		const path = this.logoPath(key);
		return {
			...(path
				? {
						logo: {
							path,
							pos: String(e?.logo_pos || "tl"),
							size: String(e?.logo_size || "m"),
						},
					}
				: {}),
			...(e?.overlay_text ? { note: String(e.overlay_text) } : {}),
		};
	}

	log(id: string, msg: string) {
		if (!this.get(id)) return;
		const key = `internal.creator.log.${id}`;
		const entries = this.store.get<{ t: number; msg: string }[]>(key, []);
		entries.push({ t: Date.now() / 1000, msg: msg.slice(0, 4000) });
		this.store.set(key, entries.slice(-500));
	}

	readLog(id: string, count = 40) {
		return this.store
			.get<{ t: number; msg: string }[]>(`internal.creator.log.${id}`, [])
			.slice(-count)
			.reverse();
	}

	addCampaign(raw: Record<string, unknown>, id?: string) {
		const c = id ? this.get(id) : null;
		if (id && !c) throw Error("Creator not found");
		if (c && c.campaign_keys.length >= 10)
			throw Error("A streamer can use up to 10 campaigns.");
		let e = cleanCampaign({ ...raw, ready: false }, c || CREATOR_DEFAULTS);
		const lib = this.library();
		const old = lib.find((x) => e.id && x.id === e.id);
		const added = e.hashtags.filter(
			(t) => !old?.hashtags.some((h) => h.toLowerCase() === t.toLowerCase()),
		);
		if (old)
			e = cleanCampaign({
				...old,
				name: e.name,
				url: e.url,
				rate: e.rate,
				brief: e.brief,
				thumb: e.thumb,
				hashtags: [...old.hashtags, ...added].slice(0, 12),
			});
		else if (lib.length >= 40) throw Error("You can have up to 40 campaigns.");
		this.saveCampaign(e);
		if (c) {
			if (!c.campaign_keys.includes(e.key)) c.campaign_keys.push(e.key);
			if (!c.campaign_use && e.ready) c.campaign_use = e.key;
			this.write(this.fix(c));
		}
		return { creator: c, campaign: e, added };
	}

	editCampaign(key: string, raw: Record<string, unknown>) {
		const old = this.campaign(key);
		if (!old) throw Error("Campaign not found");
		const added =
			raw.brief !== undefined && raw.hashtags === undefined
				? briefTags(String(raw.brief))
						.filter((t) => !old.hashtags.some((h) => h.toLowerCase() === t.toLowerCase()))
						.slice(0, 12 - old.hashtags.length)
				: [];
		const e = cleanCampaign({
			...old,
			...Object.fromEntries(
				Object.entries(raw).filter(([k, v]) => v != null && EDITABLE_CAMPAIGN.has(k)),
			),
			key,
			hashtags: raw.hashtags ?? [...old.hashtags, ...added],
			rules: { ...old.rules, ...record(raw.rules) },
			autopost: { ...record(old.autopost), ...record(raw.autopost) },
		});
		this.saveCampaign(e);
		if (e.ready && !old.ready)
			for (const c of this.all())
				if (c.campaign_keys.includes(key) && !c.campaign_use)
					this.write(this.fix({ ...c, campaign_use: key }));
		return { campaign: e, added };
	}

	dropCampaign(key: string, id?: string) {
		const e = this.campaign(key);
		if (!e) throw Error("Campaign not found");
		if (id && !this.get(id)) throw Error("Creator not found");
		const creators = id
			? [this.get(id)].filter((c): c is CreatorRecord => !!c)
			: this.all();
		if (!id)
			this.store.db
				.query("DELETE FROM entities WHERE id=? AND kind='campaign'")
				.run(`campaign-${key}`);
		for (const c of creators)
			this.write(
				this.fix({
					...c,
					campaign_keys: c.campaign_keys.filter((k) => k !== key),
					campaign_use: c.campaign_use === key ? "" : c.campaign_use,
				}),
			);
		if (!id) this.removeUnusedLogo(String(e.logo || ""));
		return e;
	}

	private logoDirectory() {
		const dir = join(this.store.root, "campaigns");
		if (
			existsSync(dir) &&
			(lstatSync(dir).isSymbolicLink() ||
				realpathSync(dir) !== join(realpathSync(this.store.root), "campaigns"))
		)
			throw Error("Unsafe logo directory");
		mkdirSync(dir, { recursive: true });
		return dir;
	}

	removeUnusedLogo(filename: string) {
		const path = this.safeLogoFile(filename);
		if (!path) return;
		const used =
			this.store.entities("campaign").some((r) => JSON.stringify(r).includes(filename)) ||
			this.store.entities("creator").some((r) => JSON.stringify(r).includes(filename)) ||
			this.store.entities("template").some((r) => JSON.stringify(r).includes(filename)) ||
			this.store.jobs().some((r) => JSON.stringify(r).includes(filename)) ||
			this.store.clips().some((r) => JSON.stringify(r).includes(filename));
		if (!used) unlinkSync(path);
	}

	async uploadLogo(key: string, data: string | null) {
		const entry = this.campaign(key);
		if (!entry) throw Error("Campaign not found");
		if (data === null) {
			const old = String(entry.logo || "");
			entry.logo = "";
			this.saveCampaign(entry);
			this.removeUnusedLogo(old);
			return entry;
		}
		if (!this.artwork) throw Error("Install media tools before uploading logos");
		if (
			data.length > Math.ceil((25 * 1024 * 1024) / 3) * 4 ||
			!/^[A-Za-z0-9+/]*={0,2}$/.test(data)
		)
			throw Error("Invalid logo data");
		const bytes = Buffer.from(data, "base64");
		if (bytes.length > 25 * 1024 * 1024) throw Error("Logo exceeds 25 MB");
		const type = artworkType(bytes);
		if (!type) throw Error("Invalid logo content");
		await this.artwork.inspect(bytes);
		const filename = `logo-${randomBytes(8).toString("hex")}.${LOGO_EXT[type]}`;
		const path = join(this.logoDirectory(), filename);
		writeFileSync(`${path}.tmp`, bytes);
		try {
			renameSync(`${path}.tmp`, path);
			const old = String(entry.logo || "");
			entry.logo = filename;
			this.saveCampaign(entry);
			this.removeUnusedLogo(old);
			return entry;
		} finally {
			if (existsSync(`${path}.tmp`)) unlinkSync(`${path}.tmp`);
		}
	}

	logoFile(key: string) {
		const path = this.logoPath(key);
		if (!path) throw Error("Logo not found");
		const bytes = readFileSync(path);
		if (bytes.length > 25 * 1024 * 1024) throw Error("Logo exceeds 25 MB");
		return { type: artworkType(bytes), data: bytes.toString("base64") };
	}

	async camera(id: string, find = false) {
		if (!this.tools) throw Error("Install media tools first");
		const adapter = new CreatorCamera(this.store, this.tools);
		if (!find) return adapter.frame(id);
		const box = await adapter.find(id);
		return {
			creator: this.update(id, { cam: box, cam_auto: !!box, cam_none: !box }),
			found: !!box,
		};
	}
}

export class CreatorRoutes {
	readonly changes: CreatorSignals;

	constructor(
		readonly store: Store,
		readonly creators: Creators,
		readonly profiles: Profiles,
		readonly campaigns: Campaigns,
		readonly deleteJob: (id: string) => Promise<void>,
	) {
		this.changes = new CreatorSignals(store);
	}

	private refresh(id: string) {
		void this.profiles.refresh(this.store, id, true).catch(() => {});
	}

	private activeLiveMap() {
		const map = new Map<string, string>();
		for (const j of this.store.jobs())
			if (
				j.kind === "live" &&
				j.options.creatorId &&
				(j.state === "queued" || j.state === "running")
			)
				map.set(j.options.creatorId, j.id);
		return map;
	}

	rows() {
		const live = this.activeLiveMap();
		return this.creators.all().map((c) => {
			if (this.profiles.needsRefresh(c)) this.refresh(c.id);
			return {
				...c,
				live_job: live.get(c.id) ?? null,
				log: this.creators.readLog(c.id, 30),
			};
		});
	}

	usage() {
		const output: Record<
			string,
			{
				streamers: { id: string; name: string; use: boolean }[];
				videos: number;
				clips: number;
				posted: number;
				planned: number;
			}
		> = {};
		for (const c of this.creators.library())
			output[c.key] = { streamers: [], videos: 0, clips: 0, posted: 0, planned: 0 };
		for (const creator of this.creators.all())
			for (const key of creator.campaign_keys)
				output[key]?.streamers.push({
					id: creator.id,
					name: creator.name,
					use: creator.campaign_use === key,
				});
		const postsByClip = new Map<string, string[]>();
		for (const p of this.store.posts()) {
			const list = postsByClip.get(p.clipId) ?? [];
			list.push(p.state);
			postsByClip.set(p.clipId, list);
		}
		const planned = new Set([
			"queued",
			"scheduled",
			"posting",
			"uploading",
			"processing",
		]);
		for (const job of this.store.jobs()) {
			const row =
				output[String(job.checkpoint.campaign || job.checkpoint.campaignKey || "")];
			if (!row || job.kind === "render") continue;
			row.videos++;
			for (const clip of this.store.clips(job.id)) {
				if (clip.state !== "succeeded") continue;
				row.clips++;
				const states = postsByClip.get(clip.id) ?? [];
				if (states.includes("posted")) row.posted++;
				if (states.some((s) => planned.has(s))) row.planned++;
			}
		}
		return output;
	}

	async follow(
		name: string,
		channels: Record<string, string>,
		record = true,
		liveOn = "",
	) {
		name = name.replace(/\s+/g, " ").trim().slice(0, 60);
		if (!name) throw Error("Pick a streamer first.");
		const normalized = Object.fromEntries(
			Object.entries(channels)
				.filter(([p, u]) => PLATFORMS.has(p) && u.trim())
				.map(([p, u]) => [p, channelLink(u)]),
		);
		if (!Object.keys(normalized).length) throw Error("Pick a streamer first.");
		const wanted = new Set(
			Object.values(normalized).map((u) => u.toLowerCase().replace(/\/$/, "")),
		);
		const all = this.creators.all();
		const existing = all.find((c) =>
			Object.values(c.channels).some((u) =>
				wanted.has(u.toLowerCase().replace(/\/$/, "")),
			),
		);
		const creator = existing
			? this.creators.update(existing.id, {
					channels: { ...normalized, ...existing.channels },
					...(record ? { auto_watch: true } : {}),
				})
			: this.creators.create({
					name,
					channels: normalized,
					channel: normalized[liveOn] || Object.values(normalized)[0],
					auto_watch: record,
				});
		if (!existing)
			this.creators.log(
				creator.id,
				record
					? "Added from Live now: clipping whenever they go live"
					: "Added from the suggestions",
			);
		this.refresh(creator.id);
		this.changes.publish(creator.id, record);
		const live = this.activeLiveMap();
		const active = live.has(creator.id);
		const others = all.filter((c) => c.id !== creator.id && live.has(c.id));
		const limit = this.store.get("liveLimit", 0);
		return {
			creator,
			existed: !!existing,
			recording: active,
			waiting_for:
				record && !active && limit > 0 && others.length >= limit ? others[0]!.name : "",
		};
	}

	async remove(id: string, keepVideos = false) {
		if (!this.creators.get(id)) throw Error("Creator not found");
		const jobs = this.store.jobs().filter((j) => j.options.creatorId === id);
		if (
			jobs.some((j) => ["queued", "running"].includes(j.state) || j.stage === "Stopping")
		)
			throw Error("This creator has active work. Stop it before removing the creator.");
		const clipIds = new Set(jobs.flatMap((j) => this.store.clips(j.id).map((c) => c.id)));
		if (
			!keepVideos &&
			this.store.posts().some((p) => p.state !== "cancelled" && clipIds.has(p.clipId))
		)
			throw Error("Keep the videos to preserve posting history.");
		for (const job of jobs) {
			if (keepVideos) {
				job.options.creatorId = null;
				this.store.saveJob(job);
			} else await this.deleteJob(job.id);
		}
		this.store.db.transaction(() => {
			this.store.db.query("DELETE FROM entities WHERE id=? AND kind='creator'").run(id);
			this.store.db
				.query("DELETE FROM settings WHERE key=?")
				.run(`internal.creator.log.${id}`);
		})();
		this.changes.publish(id, false, true);
		return { ok: true, videos: jobs.length, kept: keepVideos };
	}

	private notifyCampaign(
		key: string,
		message?: string,
		creators = this.creators.all(),
		id?: string,
	) {
		for (const c of creators)
			if (c.campaign_keys.includes(key) || id === c.id) {
				this.changes.publish(c.id);
				if (message) this.creators.log(c.id, message);
			}
	}

	async handle(raw: unknown): Promise<CreatorResult> {
		const input = creatorRequestSchema.parse(raw);
		switch (input.action) {
			case "follow":
				return this.follow(input.name, input.channels, input.record, input.liveOn);
			case "delete":
				return this.remove(input.id, input.keepVideos);
			case "list":
				return this.rows();
			case "get":
				return this.creators.get(input.id);
			case "settings":
				return this.creators.settingsFor(input.id, input.key);
			case "log":
				return { entries: this.creators.readLog(input.id, input.count) };
			case "logoFile":
				return this.creators.logoFile(input.key);
			case "cameraFrame":
				return this.creators.camera(input.id);
			case "cameraFind":
				return this.creators.camera(input.id, true);
			case "library":
				return { campaigns: this.creators.library(), usage: this.usage() };
			case "create":
			case "update": {
				const creator =
					input.action === "create"
						? this.creators.create(input.data)
						: this.creators.update(input.id, input.data);
				if (input.action === "create" || input.data.channels || input.data.channel)
					this.refresh(creator.id);
				this.changes.publish(creator.id, !!input.data.auto_watch);
				return creator;
			}
			case "brandLogo":
			case "logo": {
				const data =
					input.action === "brandLogo"
						? ((
								await this.campaigns.brandLogo(
									String(this.creators.campaign(input.key)?.id || ""),
								)
							)?.data ?? null)
						: input.data;
				if (input.action === "brandLogo" && !data)
					throw Error("This campaign has no brand picture. Upload a logo instead.");
				const result = await this.creators.uploadLogo(input.key, data);
				this.notifyCampaign(input.key);
				return result;
			}
			case "addCampaign": {
				const entry = input.data.id
					? await this.campaigns.forCreator(String(input.data.id))
					: {
							name: input.data.name,
							url: input.data.url,
							rate: input.data.rate,
							brief: input.data.brief,
						};
				const result = this.creators.addCampaign(entry, input.id);
				if (input.id) {
					this.creators.log(input.id, `Campaign added: ${result.campaign.name}`);
					this.changes.publish(input.id);
				}
				return { ...result, tags: result.added, campaigns: this.creators.library() };
			}
			case "editCampaign": {
				const result = this.creators.editCampaign(input.key, input.data);
				this.notifyCampaign(input.key, "Campaign changed");
				return result;
			}
			case "dropCampaign": {
				const affected = this.creators
					.all()
					.filter((c) => c.campaign_keys.includes(input.key));
				const result = this.creators.dropCampaign(input.key, input.id);
				this.notifyCampaign(input.key, "Campaign removed", affected, input.id);
				return result;
			}
		}
	}
}
