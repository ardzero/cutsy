import { providerUrl } from "./provider-http";
import { Artwork, artworkType } from "./artwork";
import { CreatorCamera } from "./creator-camera";
import type { Tools } from "./tools";
import { cleanBox } from "../../shared/templates";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import {
	existsSync,
	mkdirSync,
	writeFileSync,
	renameSync,
	unlinkSync,
	lstatSync,
	realpathSync,
	readFileSync,
} from "node:fs";
import defaults from "./creator-defaults.json";
import { channelLink, platformOf } from "./profiles";
import { Templates } from "./templates";
import type { Store } from "./store";
import {
	creatorRequestSchema,
	type CreatorRecord,
	type CampaignRecord,
	type CreatorResult,
} from "../../shared/creators";
const record = (value: unknown): Record<string, unknown> =>
	value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
const number = (value: unknown, lo: number, hi: number, fallback: number): number =>
	Number.isFinite(Number(value))
		? Math.max(lo, Math.min(hi, Math.trunc(Number(value))))
		: fallback;
export const tagList = (text: string): string[] => {
	const output: string[] = [];
	for (const token of text.split(/[\s,]+/)) {
		const clean = Array.from(token.replace(/[^\p{L}\p{N}_]/gu, ""))
			.slice(0, 30)
			.join("");
		if (clean && !output.some((t) => t.toLowerCase() === clean.toLowerCase()))
			output.push(clean);
		if (output.length === 12) break;
	}
	return output;
};
export const briefTags = (text: string): string[] =>
	tagList(
		[...text.matchAll(/(?<![\p{L}\p{N}_&/])#([A-Za-z0-9_]{2,30})/gu)]
			.map((m) => m[1])
			.join(" "),
	).filter((t) => !/^\d+$/.test(t));
export const cleanHook = (value: unknown): string =>
	Array.from(
		String(value || "")
			.replace(/[\p{C}\p{Z}]/gu, " ")
			.replace(/\s+/g, " ")
			.trim(),
	)
		.slice(0, 60)
		.join("");
export const cleanDescription = (value: unknown): string =>
	Array.from(
		String(value || "")
			.replace(/\r\n?/g, "\n")
			.split("\n")
			.map((line) => line.replace(/[^\P{C}\t]/gu, " ").trimEnd())
			.join("\n")
			.trim(),
	)
		.slice(0, 2000)
		.join("");
export const campaignRules = (
	raw: unknown,
	base: Record<string, unknown> = defaults.DEFAULTS,
): Record<string, unknown> => {
	const r = record(raw),
		out: Record<string, unknown> = {};
	const defaultValues = record(defaults.DEFAULTS);
	for (const [key, [lo, hi]] of Object.entries(defaults.RULE_NUM))
		out[key] = number(r[key] ?? base[key], lo!, hi!, Number(defaultValues[key]));
	const styles = ["bounce", "clean", "hype"];
	out.style =
		typeof r.style === "string" && styles.includes(r.style)
			? r.style
			: typeof base.style === "string" && styles.includes(base.style)
				? base.style
				: "bounce";
	const layouts = [
		"blur",
		"zoom",
		"crop",
		"left",
		"right",
		"fit",
		"split",
		"gameplay",
		"podcast",
	];
	out.layout =
		typeof r.layout === "string" && layouts.includes(r.layout)
			? r.layout
			: typeof base.layout === "string" && layouts.includes(base.layout)
				? base.layout
				: "blur";
	out.focus = String(r.focus || "")
		// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
		.replace(/[\x00-\x1f\x7f<>{}]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 300);
	const minLen = Number(out.min_len),
		maxLen = Number(out.max_len);
	if (minLen >= maxLen) out.min_len = Math.max(5, maxLen - 5);
	return out;
};
export const cleanCampaign = (
	raw: unknown,
	base: Record<string, unknown> = defaults.DEFAULTS,
): CampaignRecord => {
	const e = record(raw),
		name = String(e.name || "")
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 120);
	if (!name) throw Error("Give the campaign a name.");
	const brief = String(e.brief || "")
			.replace(/\r\n?/g, "\n")
			// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
			.replace(/[\x00-\x09\x0b-\x1f\x7f]+/g, " ")
			.trim()
			.slice(0, 4000),
		a = record(e.autopost);
	const accounts = Array.isArray(a.accounts)
		? a.accounts.slice(0, 20).map((v: unknown) => String(v).slice(0, 40))
		: [];
	const rate = Number(e.rate || 0);
	const rawTags = e.hashtags ?? e.tags;
	const logoPos = ["tl", "tc", "tr", "bl", "bc", "br", "full"];
	const logoSize = ["s", "m", "l"];
	return {
		key:
			typeof e.key === "string" && /^[a-z0-9]{8}$/.test(e.key)
				? e.key
				: randomBytes(4).toString("hex"),
		id:
			typeof e.id === "string" &&
			/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(e.id)
				? e.id
				: "",
		name,
		url: typeof e.url === "string" && /^https:\/\/\S{4,296}$/.test(e.url) ? e.url : "",
		rate: Number.isFinite(rate)
			? Math.round(Math.max(0, Math.min(1000, rate)) * 100) / 100
			: 0,
		brief,
		thumb:
			typeof e.thumb === "string" &&
			/^\/api\/discover\/img\?u=[\w%.-]{1,400}&w=\d{2,4}$/.test(e.thumb)
				? e.thumb
				: "",
		hashtags:
			e.hashtags == null && e.tags == null
				? briefTags(brief)
				: tagList(Array.isArray(rawTags) ? rawTags.join(" ") : String(rawTags)),
		color: number(e.color ?? -1, -1, 5, -1),
		logo:
			typeof e.logo === "string" &&
			/^logo[\w-]{0,20}\.(png|jpg|jpeg|webp|gif|mp4|mov|webm)$/i.test(e.logo)
				? e.logo
				: "",
		logo_pos:
			typeof e.logo_pos === "string" && logoPos.includes(e.logo_pos) ? e.logo_pos : "tl",
		logo_size:
			typeof e.logo_size === "string" && logoSize.includes(e.logo_size)
				? e.logo_size
				: "m",
		overlay_text: String(e.overlay_text || "")
			// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
			.replace(/[\x00-\x1f{}\\]+/g, " ")
			.trim()
			.slice(0, 60),
		rules: campaignRules(e.rules, base),
		autopost: {
			on: !!a.on && !!accounts.length,
			accounts,
			min_score: number(a.min_score ?? 70, 0, 100, 70),
			gap_min: number(a.gap_min ?? 300, 0, 10080, 300),
			cap: number(a.cap ?? 6, 1, 50, 6),
		},
		ready: e.ready === undefined ? true : !!e.ready,
	};
};
export class Creators {
	readonly templates: Templates;
	constructor(
		readonly store: Store,
		readonly tools?: Tools,
		readonly artwork = tools ? new Artwork(tools) : undefined,
	) {
		this.templates = new Templates(store);
		this.migrate();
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
			const used = new Set(this.library().map((e) => e.color));
			e.color = [0, 1, 2, 3, 4, 5].find((n) => !used.has(n)) ?? this.library().length % 6;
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
	private fix(raw: Record<string, unknown>): CreatorRecord {
		const c = {
			...structuredClone(defaults.DEFAULTS),
			id: String(raw.id || ""),
			...raw,
		} as CreatorRecord;
		const channels: Record<string, string> = {};
		for (const [p, u] of Object.entries(record(c.channels)))
			if (["youtube", "twitch", "kick"].includes(p) && u)
				channels[p] = channelLink(String(u));
		c.channel = channelLink(String(c.channel || ""));
		const p = platformOf(c.channel).toLowerCase();
		if (p && c.channel && !Object.values(channels).includes(c.channel))
			channels[p] ??= c.channel;
		c.channels = channels;
		if (!Object.values(channels).includes(c.channel))
			c.channel = channels.youtube || channels.twitch || channels.kick || "";
		if (!c.ai_every_min) c.ai_every_min = 3;
		c.campaign_keys = Array.isArray(c.campaign_keys)
			? c.campaign_keys
					.filter((k) => typeof k === "string" && !!this.campaign(k))
					.slice(0, 10)
			: [];
		const main = this.campaign(String(c.campaign_use || ""));
		if (!main?.ready) c.campaign_use = "";
		if (c.campaign_use && !c.campaign_keys.includes(c.campaign_use))
			c.campaign_keys.unshift(c.campaign_use);
		c.campaign_name = main?.ready ? main.name : "";
		c.campaign_url = main?.ready ? main.url : "";
		if (main?.ready) c.rate_per_1k = main.rate;
		return c;
	}
	migrate() {
		for (const entity of this.store.entities("creator")) {
			if (entity.data.creator_v === 1) continue;
			const raw: Record<string, unknown> = {
				...entity.data,
				id: entity.id,
				name: entity.name,
			};
			let campaigns = Array.isArray(raw.campaigns) ? raw.campaigns : [];
			if (
				!campaigns.length &&
				(raw.campaign_name ||
					raw.campaign_url ||
					raw.logo ||
					raw.overlay_text ||
					raw.campaign_tags)
			)
				campaigns = [
					{
						key: "first001",
						name: raw.campaign_name || "My campaign",
						url: raw.campaign_url,
						rate: raw.rate_per_1k,
						logo: raw.logo,
						overlay_text: raw.overlay_text,
						hashtags: tagList(String(raw.campaign_tags || "")),
					},
				];
			const keys = Array.isArray(raw.campaign_keys) ? [...raw.campaign_keys] : [];
			for (const entry of campaigns) {
				try {
					const e = cleanCampaign(entry, raw);
					if (!this.campaign(e.key)) this.saveCampaign(e);
					if (!keys.includes(e.key)) keys.push(e.key);
					if (!raw.campaign_use && e.ready) raw.campaign_use = e.key;
				} catch {}
			}
			raw.campaign_keys = keys;
			raw.campaigns = [];
			raw.campaigns_v = 3;
			raw.creator_v = 1;
			for (const k of ["logo", "logo_pos", "logo_size", "overlay_text", "campaign_tags"])
				delete raw[k];
			if (!raw.template_v) {
				if (
					!raw.template &&
					((raw.style || "bounce") !== "bounce" || (raw.layout || "blur") !== "blur")
				)
					raw.template = this.templates.forLegacy(
						String(raw.style),
						String(raw.layout || "blur"),
					);
				raw.template_v = 1;
			}
			this.write(this.fix(raw));
		}
	}
	all(): CreatorRecord[] {
		return this.store
			.entities("creator")
			.map((e) => this.fix({ ...e.data, id: e.id, name: e.name }));
	}
	get(id: string): CreatorRecord | null {
		const e = this.store.entity(id);
		return e?.kind === "creator" ? this.fix({ ...e.data, id: e.id, name: e.name }) : null;
	}
	private clean(raw: Record<string, unknown>): Record<string, unknown> {
		const out: Record<string, unknown> = {};
		for (const [key, value] of Object.entries(raw)) {
			if (
				!Object.hasOwn(defaults.DEFAULTS, key) ||
				["campaigns", "campaign_name", "campaign_url"].includes(key)
			)
				continue;
			if (key === "captions" && typeof value !== "boolean")
				throw Error("Captions must be on or off.");
			if (value == null && key !== "cam") continue;
			const bounds = (defaults.NUMERIC as Record<string, number[] | undefined>)[key];
			if (bounds) {
				if (
					(typeof value === "string" && !value.trim()) ||
					!Number.isFinite(Number(value))
				)
					throw Error(`Invalid ${key}`);
				out[key] = number(value, bounds[0]!, bounds[1]!, 0);
				continue;
			}
			if (key === "captions") {
				if (typeof value !== "boolean") throw Error("Captions must be on or off.");
				out[key] = value;
				continue;
			}
			if (
				["auto_watch", "autopost", "ai_only_on_spike", "cam_auto", "cam_none"].includes(
					key,
				)
			) {
				out[key] = !!value;
				continue;
			}
			if (key === "channels") {
				out[key] = Object.fromEntries(
					Object.entries(record(value))
						.filter(([p, u]) => ["youtube", "twitch", "kick"].includes(p) && u)
						.map(([p, u]) => [p, channelLink(String(u).trim().slice(0, 300))]),
				);
				continue;
			}
			if (key === "channel") {
				out[key] = channelLink(String(value).trim().slice(0, 300));
				continue;
			}
			if (key === "hook_text") {
				out[key] = cleanHook(value);
				continue;
			}
			if (key === "description_text") {
				out[key] = cleanDescription(value);
				continue;
			}
			if (key === "template") {
				const id = String(value).slice(0, 12);
				if (id && !this.templates.get(id))
					throw Error("That style isn't there any more. Pick another one.");
				out[key] = id;
				continue;
			}
			if (key === "cam") {
				out[key] = value === null ? null : cleanBox(value);
				continue;
			}
			if (key === "quality") {
				out[key] = String(value) === "1080" ? 1080 : 720;
				continue;
			}
			if (key === "accounts" || key === "campaign_keys") {
				out[key] = Array.isArray(value)
					? value.slice(0, key === "accounts" ? 20 : 10).map(String)
					: [];
				continue;
			}
			if (key === "rate_per_1k") {
				out[key] = Math.max(0, Math.min(1000, Number(value) || 0));
				continue;
			}
			if (key === "decide_mode") {
				out[key] = value === "either" ? "either" : "both";
				continue;
			}
			if (key === "privacy") {
				out[key] = ["public", "unlisted", "private"].includes(String(value))
					? value
					: "public";
				continue;
			}
			if (key === "lang") {
				out[key] = ["en", "ar"].includes(String(value)) ? value : "en";
				continue;
			}
			if (key === "cap_lang") {
				out[key] = [
					"rom",
					"en",
					"ur",
					"hi",
					"es",
					"pt",
					"fr",
					"de",
					"it",
					"id",
					"tr",
				].includes(String(value))
					? value
					: "";
				continue;
			}

			out[key] = String(value).trim().slice(0, 300);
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
		const data = this.clean(raw),
			name = String(data.name || "");
		if (!name) throw Error("Give the creator a name.");
		const slug =
			name
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-|-$/g, "")
				.slice(0, 40) || "creator";
		let id = slug,
			n = 2;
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
		const campaign = this.campaign(key),
			picked = this.templates.pick(null, c as { template?: string });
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
	logoPath(key: string) {
		const logo = String(this.campaign(key)?.logo || "");
		if (!logo) return null;
		const path = join(this.logoDirectory(), logo);
		return existsSync(path) &&
			lstatSync(path).isFile() &&
			!lstatSync(path).isSymbolicLink() &&
			realpathSync(path) === join(realpathSync(this.logoDirectory()), logo)
			? path
			: null;
	}
	clipExtras(key = "") {
		const e = this.campaign(key),
			path = this.logoPath(key);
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
		let e = cleanCampaign({ ...raw, ready: false }, c || defaults.DEFAULTS);
		const old = this.library().find((x) => e.id && x.id === e.id);
		const added = e.hashtags.filter(
			(t) => !old?.hashtags.some((h) => h.toLowerCase() === t.toLowerCase()),
		);
		if (old)
			e = cleanCampaign({
				...old,
				...Object.fromEntries(
					["name", "url", "rate", "brief", "thumb"].map((k) => [k, e[k]]),
				),
				hashtags: [...old.hashtags, ...added].slice(0, 12),
			});
		else if (this.library().length >= 40) throw Error("You can have up to 40 campaigns.");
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
				Object.entries(raw).filter(
					([k, v]) =>
						v != null &&
						[
							"name",
							"url",
							"rate",
							"brief",
							"hashtags",
							"overlay_text",
							"logo_pos",
							"logo_size",
							"color",
							"ready",
						].includes(k),
				),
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
	private clearLogo(key: string) {
		const e = this.campaign(key);
		if (!e) throw Error("Campaign not found");
		const old = String(e.logo || "");
		e.logo = "";
		this.saveCampaign(e);
		this.removeUnusedLogo(old);
		return e;
	}
	setLogo(key: string, data: string | null) {
		return this.uploadLogo(key, data);
	}
	private logoDirectory() {
		const directory = join(this.store.root, "campaigns");
		if (
			existsSync(directory) &&
			(lstatSync(directory).isSymbolicLink() ||
				realpathSync(directory) !== join(realpathSync(this.store.root), "campaigns"))
		)
			throw Error("Unsafe logo directory");
		mkdirSync(directory, { recursive: true });
		return directory;
	}

	removeUnusedLogo(filename: string) {
		if (!/^logo[\w-]{0,20}\.(png|jpg|jpeg|webp|gif|mp4|mov|webm)$/i.test(filename))
			return;
		const directory = this.logoDirectory(),
			path = join(directory, filename);
		if (
			!existsSync(path) ||
			lstatSync(path).isSymbolicLink() ||
			!lstatSync(path).isFile() ||
			realpathSync(path) !== join(realpathSync(directory), filename)
		)
			return;
		const records = [
			...this.store.entities("creator"),
			...this.store.entities("campaign"),
			...this.store.entities("template"),
			...this.store.jobs(),
			...this.store.clips(),
		];
		if (records.some((r) => JSON.stringify(r).includes(filename))) return;
		unlinkSync(path);
	}
	async uploadLogo(key: string, data: string | null) {
		if (data === null) return this.clearLogo(key);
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
		const entry = this.campaign(key);
		if (!entry) throw Error("Campaign not found");
		const extension: Record<string, string> = {
			"image/png": "png",
			"image/jpeg": "jpg",
			"image/webp": "webp",
			"image/gif": "gif",
			"video/mp4": "mp4",
			"video/quicktime": "mov",
			"video/webm": "webm",
		};
		const directory = this.logoDirectory();
		mkdirSync(directory, { recursive: true });
		const filename = `logo-${randomBytes(8).toString("hex")}.${extension[type]}`,
			path = join(directory, filename);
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
		if (find) {
			const box = await adapter.find(id);
			return {
				creator: this.update(id, { cam: box, cam_auto: !!box, cam_none: !box }),
				found: !!box,
			};
		}
		return adapter.frame(id);
	}

	async handle(raw: unknown): Promise<CreatorResult> {
		const input = creatorRequestSchema.parse(raw);
		switch (input.action) {
			case "follow":
			case "delete":
			case "brandLogo":
				throw Error("Use creator route handler");
			case "logo":
				return this.uploadLogo(input.key, input.data);
			case "logoFile":
				return this.logoFile(input.key);
			case "cameraFrame":
				return this.camera(input.id);
			case "cameraFind":
				return this.camera(input.id, true);
			case "list":
				return this.all();
			case "get":
				return this.get(input.id);
			case "create":
				return this.create(input.data);
			case "update":
				return this.update(input.id, input.data);
			case "settings":
				return this.settingsFor(input.id, input.key);
			case "log":
				return { entries: this.readLog(input.id, input.count) };
			case "library":
				return this.library();
			case "addCampaign":
				return this.addCampaign(input.data, input.id);
			case "editCampaign":
				return this.editCampaign(input.key, input.data);
			case "dropCampaign":
				return this.dropCampaign(input.key, input.id);
		}
	}
}
