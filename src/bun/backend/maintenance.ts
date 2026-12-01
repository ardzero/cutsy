import { AIClient } from "./ai";
import { AlertRuntime } from "./alert-runtime";
import { join, dirname } from "node:path";
import {
	maintenanceSchema,
	type MaintenanceRequest,
	type MaintenanceResult,
} from "../../shared/maintenance";
import type { Store } from "./store";
import type { NativeServices } from "./service";
import { UsageLedger } from "./usage";
import { Notices } from "./notices";
import { Storage, cleanupStorage } from "./storage";
import { Updates, currentVersion } from "./updates";
import { Alerts } from "./alerts";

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
	) {
		this.alertRuntime = new AlertRuntime(store, () => this.alertConfig(), fetcher);
		this.usage = new UsageLedger(store);
		this.notices = new Notices(store);
		this.storage = new Storage(
			store.root,
			process.env.CUTSY_STORAGE_FILE ?? join(dirname(store.root), "cutsy-storage.json"),
			Boolean(process.env.CUTSY_DATA),
		);
		this.updates = new Updates(
			store,
			currentVersion(process.cwd()),
			() => currentVersion(process.cwd()),
			fetcher,
		);
		this.updates.noteVersion(store.jobs().length > 0);
	}
	private async alertConfig() {
		const s = this.store.get("alerts", {
			telegramChat: "",
			digestHour: 9,
			lastDigest: "",
		});
		const secret = async (name: string) =>
			(await Bun.secrets.get({ service: "com.ardzero.cutsy.alerts", name })) ?? "";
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
					await new AIClient(this.store, this.fetcher).status(),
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
				this.updates.native?.setAuto(r.on);
				return null;
			case "updateInstall": {
				if (!this.updates.native?.canInstall()[0])
					throw Error("Configure the native release URL first");
				await this.updates.native.installSoon();
				return null;
			}
			case "updates":
				if (this.updates.native) await this.updates.native.checkOnly();
				return {
					update: this.updates.native ? null : await this.updates.check(r.force),
					state: this.updates.state(),
					updated: this.updates.updated(),
				};
			case "alertSettings": {
				const c = await this.alertConfig();
				return {
					discordConfigured: Boolean(c.discordWebhook),
					telegramConfigured: Boolean(c.telegramToken && c.telegramChat),
					telegramChat: c.telegramChat,
					digestHour: c.digestHour,
				};
			}
			case "alertSave": {
				if (r.discordWebhook) {
					const u = new URL(r.discordWebhook);
					if (
						u.protocol !== "https:" ||
						!["discord.com", "discordapp.com"].includes(u.hostname) ||
						!u.pathname.startsWith("/api/webhooks/") ||
						u.username ||
						u.password
					)
						throw new Error("Enter a Discord webhook URL");
				}
				for (const [name, value] of [
					["discord", r.discordWebhook],
					["telegram", r.telegramToken],
				] as const) {
					if (value === undefined) continue;
					if (value)
						await Bun.secrets.set({ service: "com.ardzero.cutsy.alerts", name, value });
					else await Bun.secrets.delete({ service: "com.ardzero.cutsy.alerts", name });
				}
				this.store.set("alerts", {
					...this.store.get("alerts", {}),
					telegramChat: r.telegramChat,
					digestHour: r.digestHour,
				});
				return null;
			}
			case "alertTest": {
				const c = await this.alertConfig();
				return {
					problems: await new Alerts(() => c, this.notices, this.fetcher).send(
						"Cutsy: your alerts are connected.",
					),
				};
			}
		}
	}
}
