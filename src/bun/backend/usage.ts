import type { UsageStatus, UsageBrief } from "../../shared/usage";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Store } from "./store";
import type { Usage } from "../../shared/model";

export const usageContext = new AsyncLocalStorage<{ creator?: string; where?: string }>();
const day = (time: number) => {
	const d = new Date(time);
	return [
		d.getFullYear(),
		String(d.getMonth() + 1).padStart(2, "0"),
		String(d.getDate()).padStart(2, "0"),
	].join("-");
};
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
	brief(status: UsageStatus, now = Date.now()): UsageBrief {
		const midnight = new Date(now);
		midnight.setHours(0, 0, 0, 0);
		const row = this.store.db
			.query<{ calls: number; tokens: number }, [number]>(
				"SELECT count(*) AS calls,coalesce(sum(input+output),0) AS tokens FROM usage WHERE time>=?",
			)
			.get(midnight.getTime())!;
		return { ...status, today_calls: row.calls, today_tokens: row.tokens };
	}
	overview(
		status: UsageStatus,
		creatorNames: Record<string, string> = {},
		now = Date.now(),
	) {
		return { ...this.summary(creatorNames, now), ...this.brief(status, now) };
	}
	summary(creatorNames: Record<string, string> = {}, now = Date.now()) {
		const rows = this.store.db
			.query<Usage & { creator: string | null; place: string | null }, []>(
				"SELECT usage.*, usage_context.creator, usage_context.place FROM usage LEFT JOIN usage_context ON usage.id=usage_context.id ORDER BY usage.time DESC, usage.id DESC",
			)
			.all();
		const daily = Array.from({ length: 30 }, (_, i) => ({
			day: day(now - (29 - i) * 86400000),
			tokens: 0,
			calls: 0,
		}));
		const purposes = new Map<string, [string, number, number]>(),
			creators = new Map<string, [string, number, number]>();
		const add = (map: typeof purposes, name: string, tokens: number) => {
			const value = map.get(name) ?? [name, 0, 0];
			value[1] += tokens;
			value[2]++;
			map.set(name, value);
		};
		let today_calls = 0,
			today_tokens = 0,
			tokens_total = 0;
		const midnight = new Date(now);
		midnight.setHours(0, 0, 0, 0);
		for (const r of rows) {
			const tokens = r.input + r.output;
			tokens_total += tokens;
			if (r.time >= midnight.getTime()) {
				today_calls++;
				today_tokens += tokens;
			}
			const d = daily.find((d) => d.day === day(r.time));
			if (d) {
				d.tokens += tokens;
				d.calls++;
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
