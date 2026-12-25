import { AsyncLocalStorage } from "node:async_hooks";
import { dirname, join } from "node:path";
import {
	maintenanceSchema,
	type MaintenanceRequest,
	type MaintenanceResult,
} from "../../shared/maintenance";
import type { Usage } from "../../shared/model";
import type { UsageStatus } from "../../shared/usage";
import { AIClient } from "./ai";
import { AlertRuntime } from "./alerts";
import type { NativeServices } from "./service";
import { Storage, cleanupStorage } from "./storage";
import type { Store } from "./store";
import { version } from "../../shared/version";
import { releaseNotes } from "./release-notes";
import { Updates } from "./updates";
import { dayKey } from "./util";

export interface Notice {
	id: number;
	t: number;
	kind: string;
	title: string;
	body: string;
	link: string;
	read: boolean;
}

export class Notices {
	constructor(readonly store: Store) {
		store.db.exec(
			"CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY AUTOINCREMENT,t REAL,kind TEXT,title TEXT,body TEXT,link TEXT,ref TEXT UNIQUE,read_at REAL)",
		);
	}

	add(kind: string, title: string, body = "", link = "", ref?: string) {
		this.store.db.transaction(() => {
			this.store.db
				.query(
					"INSERT OR IGNORE INTO notices(t,kind,title,body,link,ref) VALUES(?,?,?,?,?,?)",
				)
				.run(
					Date.now() / 1000,
					kind.slice(0, 20),
					title.slice(0, 160),
					body.slice(0, 400),
					link.slice(0, 200),
					ref || null,
				);
			this.store.db.exec(
				"DELETE FROM notices WHERE id NOT IN (SELECT id FROM notices ORDER BY t DESC,id DESC LIMIT 100)",
			);
		})();
	}

	mine(limit = 40) {
		const items = this.store.db
			.query<Omit<Notice, "read"> & { read_at: number | null }, [number]>(
				"SELECT * FROM notices ORDER BY t DESC,id DESC LIMIT ?",
			)
			.all(Math.min(100, Math.max(1, Math.trunc(limit))))
			.map(({ read_at, ...r }) => ({ ...r, read: read_at !== null }));
		return { unread: this.unread(), items };
	}

	unread() {
		return this.store.db
			.query<{ n: number }, []>("SELECT count(*) AS n FROM notices WHERE read_at IS NULL")
			.get()!.n;
	}

	readAll() {
		this.store.db
			.query("UPDATE notices SET read_at=? WHERE read_at IS NULL")
			.run(Date.now() / 1000);
	}
}

export const usageContext = new AsyncLocalStorage<{ creator?: string; where?: string }>();

export class UsageLedger {
	constructor(readonly store: Store) {
		store.db.exec(
			"CREATE TABLE IF NOT EXISTS usage_context(id INTEGER PRIMARY KEY REFERENCES usage(id), creator TEXT, place TEXT)",
		);
	}

	record(
		input: number,
		output: number,
		provider: string,
		model: string,
		purpose: string,
		jobId: string | null,
	) {
		this.store.db.transaction(() => {
			this.store.usage(input, output, provider, model, purpose.slice(0, 60), jobId);
			const job = jobId ? this.store.job(jobId) : undefined;
			const context = usageContext.getStore() ?? {
				creator: job?.options.creatorId,
				where: job?.title,
			};
			this.store.db
				.query("INSERT INTO usage_context VALUES(last_insert_rowid(),?,?)")
				.run(context?.creator ?? null, (context?.where ?? "").slice(0, 200));
		})();
	}

	overview(
		status: UsageStatus,
		creatorNames: Record<string, string> = {},
		now = Date.now(),
	) {
		return { ...status, ...this.summary(creatorNames, now) };
	}

	summary(creatorNames: Record<string, string> = {}, now = Date.now()) {
		const rows = this.store.db
			.query<Usage & { creator: string | null; place: string | null }, []>(
				"SELECT usage.*, usage_context.creator, usage_context.place FROM usage LEFT JOIN usage_context ON usage.id=usage_context.id ORDER BY usage.time DESC, usage.id DESC",
			)
			.all();
		const daily = Array.from({ length: 30 }, (_, i) => ({
			day: dayKey(new Date(now - (29 - i) * 86400000)),
			tokens: 0,
			calls: 0,
		}));
		const byDay = new Map(daily.map((d) => [d.day, d]));
		const purposes = new Map<string, [string, number, number]>();
		const creators = new Map<string, [string, number, number]>();
		const add = (map: typeof purposes, name: string, tokens: number) => {
			const entry = map.get(name) ?? [name, 0, 0];
			entry[1] += tokens;
			entry[2]++;
			map.set(name, entry);
		};
		let today_calls = 0;
		let today_tokens = 0;
		let tokens_total = 0;
		const midnight = new Date(now).setHours(0, 0, 0, 0);
		for (const r of rows) {
			const tokens = r.input + r.output;
			tokens_total += tokens;
			if (r.time >= midnight) {
				today_calls++;
				today_tokens += tokens;
			}
			const bucket = byDay.get(dayKey(new Date(r.time)));
			if (bucket) {
				bucket.tokens += tokens;
				bucket.calls++;
			}
			add(purposes, r.purpose, tokens);
			add(creators, creatorNames[r.creator ?? ""] ?? "No creator", tokens);
		}
		return {
			today_calls,
			today_tokens,
			calls_total: rows.length,
			tokens_total,
			daily,
			by_purpose: [...purposes.values()].sort((a, b) => b[1] - a[1]),
			by_creator: [...creators.values()].sort((a, b) => b[1] - a[1]),
			recent: rows.slice(0, 60).map((r) => ({
				t: r.time / 1000,
				tokens: r.input + r.output,
				purpose: r.purpose,
				where: r.place ?? "",
				creator_name: creatorNames[r.creator ?? ""] ?? "",
			})),
		};
	}
}

export class Maintenance {
	readonly alertRuntime: AlertRuntime;
	readonly usage: UsageLedger;
	readonly notices: Notices;
	readonly storage: Storage;
	readonly updates: Updates;

	constructor(
		readonly store: Store,
		readonly native: NativeServices,
		readonly fetcher: typeof fetch = fetch,
		readonly ai = new AIClient(store, fetcher),
	) {
		this.alertRuntime = new AlertRuntime(store, () => this.alertConfig(), fetcher);
		this.usage = new UsageLedger(store);
		this.notices = new Notices(store);
		this.storage = new Storage(
			store.root,
			process.env.CUTSY_STORAGE_FILE ?? join(dirname(store.root), "cutsy-storage.json"),
			Boolean(process.env.CUTSY_DATA),
		);
		this.updates = new Updates(store, version);
		this.updates.noteVersion(store.jobs().length > 0);
	}

	private async alertConfig() {
		const s = this.store.get("alerts", {
			telegramChat: "",
			digestHour: 9,
			lastDigest: "",
		});
		const secret = async (name: string) =>
			(await Bun.secrets.get({ service: "sh.nexzen.cutsy.alerts", name })) ?? "";
		return {
			...s,
			discordWebhook: await secret("discord"),
			telegramToken: await secret("telegram"),
		};
	}

	async handle(raw: MaintenanceRequest): Promise<MaintenanceResult> {
		const r = maintenanceSchema.parse(raw);
		switch (r.type) {
			case "usage":
				return this.usage.overview(
					await this.ai.status(),
					Object.fromEntries(this.store.entities("creator").map((c) => [c.id, c.name])),
				);
			case "notices":
				return this.notices.mine(r.limit);
			case "readNotices":
				this.notices.readAll();
				return null;
			case "storageCleanup":
				return cleanupStorage(this.store);
			case "storage":
				return this.storage.info();
			case "storageOpen":
				this.native.openPath(this.store.root);
				return null;
			case "storageChoose": {
				const p = await this.native.pickFolder();
				return p ? this.storage.change(p, r.move) : null;
			}
			case "storageCancel":
				this.storage.cancelChange();
				return null;
			case "updateAuto":
				this.store.set("autoUpdate", r.on);
				this.updates.native?.setAuto(r.on);
				return null;
			case "updateInstall":
				if (!this.updates.native?.canInstall()[0])
					throw Error("Configure the native release URL first");
				await this.updates.native.installSoon();
				return null;
			case "updateChannel":
				if (!this.updates.native) throw Error("Updates are unavailable in this build.");
				// Picking the running channel again cancels a switch that is still waiting.
				if (r.channel === this.updates.channel) this.updates.native.cancelSwitch();
				// Runs in the background and restarts Cutsy; progress shows in the update state.
				else void this.updates.native.switchChannel(r.channel);
				return null;
			case "releaseNotes":
				return releaseNotes(r.version, this.fetcher);
			case "updates":
				if (r.check) await this.updates.native?.checkOnly();
				return {
					update: null,
					state: this.updates.state(),
					updated: this.updates.updated(),
				};
		}
	}
}
