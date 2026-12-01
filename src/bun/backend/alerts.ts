import type { Notices } from "./notices";
export interface AlertConfig {
	discordWebhook: string;
	telegramToken: string;
	telegramChat: string;
	digestHour: number;
	lastDigest: string;
}
export class Alerts {
	constructor(
		readonly config: () => AlertConfig,
		readonly notices: Notices,
		readonly fetcher: typeof fetch = fetch,
		readonly signal?: AbortSignal,
	) {}
	configured() {
		const c = this.config();
		return Boolean(c.discordWebhook || (c.telegramToken && c.telegramChat));
	}
	async send(text: string) {
		const c = this.config(),
			problems: string[] = [];
		const post = async (name: string, url: string, body: unknown) => {
			try {
				const r = await this.fetcher(url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
					signal: AbortSignal.any([
						AbortSignal.timeout(15000),
						...(this.signal ? [this.signal] : []),
					]),
					redirect: "error",
				});
				if (!r.ok) problems.push(name + " said " + r.status);
				await r.body?.cancel();
			} catch {
				problems.push(name + ": could not connect");
			}
		};
		if (c.discordWebhook) {
			let u: URL | undefined;
			try {
				u = new URL(c.discordWebhook);
			} catch {}
			if (
				!u ||
				u.protocol !== "https:" ||
				!["discord.com", "discordapp.com"].includes(u.hostname) ||
				!u.pathname.startsWith("/api/webhooks/")
			)
				problems.push("Discord: invalid webhook");
			else
				await post("Discord", u.href, {
					content: text.slice(0, 1900),
					allowed_mentions: { parse: [] },
				});
		}
		if (c.telegramToken && c.telegramChat)
			await post(
				"Telegram",
				"https://api.telegram.org/bot" +
					encodeURIComponent(c.telegramToken) +
					"/sendMessage",
				{ chat_id: c.telegramChat, text: text.slice(0, 3900) },
			);
		return problems;
	}
	notify(text: string, kind = "live", link = "") {
		this.notices.add(kind, text.slice(0, 1).toUpperCase() + text.slice(1, 160), "", link);
		if (this.configured()) void this.send("Cutsy: " + text).catch(() => {});
	}
	async digest(
		makeSummary: () => Promise<string>,
		saveLast: (day: string) => void,
		now = new Date(),
	) {
		const c = this.config(),
			today = [
				now.getFullYear(),
				String(now.getMonth() + 1).padStart(2, "0"),
				String(now.getDate()).padStart(2, "0"),
			].join("-");
		if (!this.configured() || now.getHours() !== c.digestHour || c.lastDigest === today)
			return;
		saveLast(today);
		return this.send(await makeSummary());
	}
}
