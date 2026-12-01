import { createHash } from "node:crypto";
import type { Store } from "./store";
import { Alerts, type AlertConfig } from "./alerts";
import { Notices } from "./notices";
import { cleanupStorage } from "./storage";
export class AlertOutbox {
	constructor(readonly store: Store) {
		store.db.exec(
			"CREATE TABLE IF NOT EXISTS alert_outbox(ref TEXT PRIMARY KEY,text TEXT,state TEXT,created INTEGER,error TEXT)",
		);
	}
	enqueue(title: string, detail: string, ref?: string) {
		this.store.db
			.query("INSERT OR IGNORE INTO alert_outbox VALUES(?,?,'pending',?,'')")
			.run(
				ref ??
					createHash("sha256")
						.update(title + "\n" + detail)
						.digest("hex"),
				("Cutsy: " + title + (detail ? "\n" + detail : "")).slice(0, 3900),
				Date.now(),
			);
	}
}
export interface AwakeChild {
	kill(): unknown;
	exited: Promise<unknown>;
}
export class KeepAwake {
	private child: AwakeChild | undefined;
	private stopped = false;
	constructor(
		readonly spawn: (args: string[]) => AwakeChild = (args) =>
			Bun.spawn(args, { stdout: "ignore", stderr: "ignore" }),
		readonly platform = process.platform,
		readonly pid = process.pid,
	) {}
	update(enabled: boolean, busy: boolean) {
		if (this.stopped || this.platform !== "darwin" || !enabled || !busy) {
			this.release();
			return;
		}
		if (this.child) return;
		try {
			const child = this.spawn(["/usr/bin/caffeinate", "-i", "-w", String(this.pid)]);
			this.child = child;
			void child.exited
				.catch(() => {})
				.finally(() => {
					if (this.child === child) this.child = undefined;
				});
		} catch {
			this.child = undefined;
		}
	}
	private release() {
		const child = this.child;
		this.child = undefined;
		try {
			child?.kill();
		} catch {}
	}
	stop() {
		this.stopped = true;
		this.release();
	}
}
export class AlertRuntime {
	private controller = new AbortController();
	private running = false;
	private stopped = false;
	private timers: ReturnType<typeof setInterval>[] = [];
	readonly outbox: AlertOutbox;
	constructor(
		readonly store: Store,
		readonly config: () => Promise<AlertConfig>,
		readonly fetcher: typeof fetch = fetch,
		readonly awake = new KeepAwake(),
		readonly now = () => new Date(),
	) {
		this.outbox = new AlertOutbox(store);
		// A claimed delivery after a crash is ambiguous. Do not resend a possible success.
		store.db.exec("UPDATE alert_outbox SET state='uncertain' WHERE state='sending'");
	}
	busy() {
		return this.store.jobs().some((j) => j.state === "running" || j.state === "queued");
	}
	pulse() {
		this.awake.update(this.store.get<boolean>("keepAwake", false) === true, this.busy());
	}
	start() {
		if (this.timers.length || this.stopped) return;
		this.timers = [
			setInterval(() => this.pulse(), 1000),
			setInterval(() => void this.tick(), 5000),
		];
		this.pulse();
		void this.tick();
	}
	stop() {
		this.stopped = true;
		this.controller.abort();
		for (const timer of this.timers) clearInterval(timer);
		this.timers = [];
		this.awake.stop();
	}
	async tick() {
		if (this.running || this.stopped) return;
		this.running = true;
		try {
			this.pulse();
			const config = await this.config();
			if (this.stopped) return;
			const alerts = new Alerts(
				() => config,
				new Notices(this.store),
				this.fetcher,
				this.controller.signal,
			);
			if (alerts.configured()) {
				for (let i = 0; i < 20 && !this.stopped; i++) {
					const row = this.store.db
						.transaction(() => {
							const r = this.store.db
								.query<{ ref: string; text: string }, []>(
									"SELECT ref,text FROM alert_outbox WHERE state='pending' ORDER BY created LIMIT 1",
								)
								.get();
							if (r)
								this.store.db
									.query("UPDATE alert_outbox SET state='sending' WHERE ref=?")
									.run(r.ref);
							return r;
						})
						.immediate();
					if (!row) break;
					let error = "";
					try {
						error = (await alerts.send(row.text)).join("; ");
					} catch {
						error = "Alert delivery failed";
					}
					this.store.db
						.query("UPDATE alert_outbox SET state=?,error=? WHERE ref=?")
						.run(error ? "failed" : "sent", error, row.ref);
				}
				if (this.stopped) return;
				await alerts.digest(
					async () => {
						const jobs = this.store.jobs(),
							clips = this.store.clips().filter((c) => c.state !== "dropped");
						return (
							"Cutsy daily summary: " +
							jobs.filter((j) => j.state === "succeeded").length +
							" videos completed, " +
							clips.length +
							" clips, " +
							jobs.filter((j) => j.state === "failed").length +
							" failed."
						);
					},
					(day) => {
						if (this.store.get("alerts", { lastDigest: "" }).lastDigest === day)
							throw new Error("Digest already claimed");
						this.store.set("alerts", {
							...this.store.get("alerts", {}),
							lastDigest: day,
						});
					},
					this.now(),
				);
			}
			// Storage cleanup has its own pressure threshold and protects active jobs.
			cleanupStorage(this.store);
		} catch {
			/* Notification or cleanup failures never escape into the job lifecycle. */
		} finally {
			this.running = false;
		}
	}
}
