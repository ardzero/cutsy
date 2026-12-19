import { ProviderStatusError } from "./provider-http";
import { Discover, picture } from "./discover";
import { briefTags } from "./creators";
import { campaignRequestSchema, type CampaignResult } from "../../shared/campaigns";
const page = "https://contentrewards.com/c/campaigns/",
	source = "Content Rewards";
const platforms: Record<string, string> = {
	tiktok: "TikTok",
	instagram: "Instagram",
	youtube: "YouTube",
	x: "X",
	facebook: "Facebook",
	snapchat: "Snapchat",
};
const validId = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const text = (value: unknown, limit: number) =>
	String(value || "")
		// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
		.replace(/[\x00-\x1f\x7f]+/g, " ")
		.replaceAll("$$", "$")
		.trim()
		.slice(0, limit);
const long = (value: unknown, limit: number) => {
	let s = String(value || "")
		.replace(/\r\n?/g, "\n")
		// oxlint-disable-next-line eslint/no-control-regex -- strips ASCII control characters
		.replace(/[\x00-\x09\x0b-\x1f\x7f]+/g, " ")
		.split("\n")
		.map((s) => s.trim())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n");
	if (s.startsWith("$$")) s = s.slice(1);
	return s.trim().slice(0, limit);
};
const money = (value: unknown) => {
	const n = Number(value);
	return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) / 100 : 0;
};
const when = (value: unknown) => {
	const n = Number(value) / 1000;
	return n > 0 && n < 1e11 ? n : 0;
};
export const payload = (html: string): string =>
	[...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)]
		.flatMap((m) => {
			try {
				return [JSON.parse(`"${m[1]}"`)];
			} catch {
				return [];
			}
		})
		.join("");
const arrayAt = (input: string, start: number): unknown[] => {
	let depth = 0,
		quoted = false,
		escaped = false;
	for (let i = start; i < input.length; i++) {
		const c = input[i];
		if (quoted) {
			if (escaped) escaped = false;
			else if (c === "\\") escaped = true;
			else if (c === '"') quoted = false;
			continue;
		}
		if (c === '"') {
			quoted = true;
			continue;
		}
		if (c === "[" || c === "{") depth++;
		if (c === "]" || c === "}") {
			depth--;
			if (depth === 0) {
				try {
					const value = JSON.parse(input.slice(start, i + 1));
					return Array.isArray(value) ? value : [];
				} catch {
					return [];
				}
			}
		}
	}
	return [];
};
type CampaignRow = {
	id: string;
	title: string;
	brand: string;
	category: string;
	about: string;
	rate: number;
	pool: boolean;
	budget: number;
	spent: number;
	left: number;
	creators: number;
	platforms: (string | undefined)[];
	verified: boolean;
	apply: boolean;
	launched: number;
	thumb: string;
	logo: string;
	url: string;
};

type CampaignPayout = {
	platform: string | undefined;
	rate: number;
	min: number;
	max: number;
};

type CampaignDetail = {
	id: string;
	title: string;
	brief: string;
	payouts: CampaignPayout[];
	rules: number;
	requirements: number;
	files: number;
	approval: boolean;
	url: string;
	source: string;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
	Boolean(v && typeof v === "object" && !Array.isArray(v));

export const campaignRow = (c: Record<string, unknown>): CampaignRow | null => {
	const id = String(c.id || ""),
		title = text(c.title, 120);
	if (!validId(id) || !title) return null;
	return {
		id,
		title,
		brand: text(c.brand, 60),
		category: text(c.category, 40),
		about: text(c.description, 500),
		rate: money(c.payoutSortRaw),
		pool: c.type !== "cpm",
		budget: money(c.budgetTotalRaw),
		spent: money(c.budgetSpentRaw),
		left: money(c.availableBudgetRaw),
		creators: Math.trunc(money(c.creatorCountRaw)),
		platforms: (Array.isArray(c.platforms) ? c.platforms : [])
			.filter((p): p is string => typeof p === "string" && Object.hasOwn(platforms, p))
			.slice(0, 6)
			.map((p) => platforms[p]),
		verified: !!c.isVerified,
		apply: !!c.requiresApplication,
		launched: when(c.launchedAtMs),
		thumb: picture(String(c.thumbnail || ""), 640),
		logo: picture(String(c.avatar || ""), 160),
		url: page + id,
	};
};
export const parseCampaigns = (html: string): CampaignRow[] => {
	const raw = payload(html),
		seen = new Set<string>(),
		rows: CampaignRow[] = [];
	for (const match of raw.matchAll(/"campaigns":\[/g))
		for (const entry of arrayAt(raw, match.index + match[0].length - 1)) {
			const row = isRecord(entry) ? campaignRow(entry) : null;
			if (row && !seen.has(row.id)) {
				seen.add(row.id);
				rows.push(row);
			}
		}
	return rows;
};
export const parseCampaignDetail = (
	html: string,
	id: string,
): CampaignDetail | Record<string, never> => {
	const raw = payload(html);
	let data: Record<string, unknown> = {};
	for (const match of raw.matchAll(/"queries":\[/g))
		for (const query of arrayAt(raw, match.index + match[0].length - 1)) {
			if (!isRecord(query)) continue;
			const key = query.queryKey,
				state = isRecord(query.state) ? query.state : undefined,
				d = state?.data;
			if (
				Array.isArray(key) &&
				key.length === 3 &&
				key[0] === "campaigns" &&
				key[2] === id &&
				isRecord(d)
			)
				data = key[1] === "detail" ? { ...data, ...d } : { ...d, ...data };
		}
	const title = text(data.name || data.title, 120);
	if (!title) return {};
	const config = isRecord(data.configuration) ? data.configuration : {},
		need = isRecord(config.requirement) ? config.requirement : {},
		counts = isRecord(data.briefCounts) ? data.briefCounts : {};
	const rawPayouts = config.payoutModel || data.payouts;
	const pays = (Array.isArray(rawPayouts) ? rawPayouts : [])
		.filter(
			(p): p is Record<string, unknown> =>
				isRecord(p) &&
				typeof p.platform === "string" &&
				Object.hasOwn(platforms, p.platform),
		)
		.slice(0, 6)
		.map((p) => ({
			platform: platforms[String(p.platform)],
			rate: money(p.rate ?? p.rateCents) / 100,
			min: money(p.minPayout ?? p.minPayoutCents) / 100,
			max: money(p.maxPayout ?? p.maxPayoutCents) / 100,
		}));
	const count = (v: unknown) =>
		Number.isInteger(v) && Number(v) >= 0 && Number(v) < 1000 ? Number(v) : 0;
	return {
		id,
		title,
		brief: long(data.description, 4000),
		payouts: pays,
		rules: count(counts.contentRules),
		requirements: count(counts.creatorRequirements),
		files: count(counts.references),
		approval: !!need.preApproval || !!data.requiresApplication,
		url: page + id,
		source,
	};
};
export const readBrief = (raw: string) => {
	const names: string[] = [];
	for (const match of raw.matchAll(
		/(?<![\p{L}\p{N}_/.@])@([A-Za-z0-9_][A-Za-z0-9_.]{1,29})/gu,
	)) {
		const name = match[1]!.replace(/\.+$/, "");
		if (name.length > 1 && !names.some((n) => n.toLowerCase() === name.toLowerCase()))
			names.push(name);
	}
	return { tags: briefTags(raw).slice(0, 12), names: names.slice(0, 5) };
};
export class Campaigns {
	constructor(readonly discover = new Discover()) {}
	async listing(): Promise<CampaignRow[]> {
		return this.discover.cache.shared(
			"campaigns",
			1800_000,
			async () => {
				const rows = parseCampaigns(
					await this.discover.profiles.http.text(
						"https://contentrewards.com/c/discover/clipping",
					),
				);
				if (!rows.length) throw Error("No campaigns found in the page");
				return rows;
			},
			true,
		);
	}
	async detail(id: string): Promise<CampaignDetail> {
		if (!validId(id)) throw Error("Campaign not found");
		const result = await this.discover.cache.shared(
			`campaign:${id}`,
			1800_000,
			async () => {
				try {
					return parseCampaignDetail(
						await this.discover.profiles.http.text(page + id),
						id,
					);
				} catch (error) {
					if (error instanceof ProviderStatusError && error.status === 404) return {};
					throw error;
				}
			},
			true,
		);
		if (!("title" in result) || typeof result.title !== "string")
			throw Error("Campaign not found");
		return result as CampaignDetail;
	}
	async forCreator(id: string) {
		if (!validId(id)) throw Error("Campaign not found");
		let row: CampaignRow | undefined;
		try {
			row = (await this.listing()).find((r) => r.id === id);
		} catch {}
		let detail: Partial<CampaignDetail> = {};
		try {
			detail = await this.detail(id);
		} catch (error) {
			if (!row) throw error;
		}
		if (!row && !detail.title) throw Error("Campaign not found");
		return {
			id,
			name: detail.title || row?.title,
			url: page + id,
			rate:
				row && !row.pool
					? row.rate
					: Math.max(0, ...(detail.payouts || []).map((p) => p.rate)),
			brief: detail.brief || row?.about || "",
			thumb: row?.thumb || "",
		};
	}
	async brandLogo(id: string) {
		if (!validId(id)) throw Error("Campaign not found");
		const row = (await this.listing()).find((r) => r.id === id);
		const url = row?.logo
			? new URL(row.logo, "https://local.invalid").searchParams.get("u")
			: null;
		return url ? this.discover.image(url, 640) : null;
	}
	async handle(raw: unknown): Promise<CampaignResult> {
		const input = campaignRequestSchema.parse(raw);
		switch (input.action) {
			case "list":
				return this.listing();
			case "detail":
				return this.detail(input.id);
			case "forCreator":
				return this.forCreator(input.id);
			case "logo":
				return this.brandLogo(input.id);
			case "readBrief":
				return readBrief(input.text);
		}
	}
}
