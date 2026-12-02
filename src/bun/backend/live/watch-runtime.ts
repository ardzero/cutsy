import { activeFor, followCampaign } from "./settings";
import { verificationLiveAutomation } from "./verification";
import { AIClient } from "../ai";
import { Creators } from "../creators";
import { CreatorSignals } from "../creator-signals";
import { Profiles } from "../profiles";
import { Jobs } from "../jobs";
import { Templates } from "../templates";
import { Media } from "../media";
import { resolveLive } from "./resolve";
import { LiveWatcher } from "./watch";
import type { Store } from "../store";
import type { Tools } from "../tools";
import type { LiveWatchProfile } from "./watch-policy";

/** One scheduler per worker. Database signals make service changes visible across processes. */
export class WatchRuntime {
	readonly creators: Creators;
	readonly signals: CreatorSignals;
	readonly watcher: LiveWatcher;
	private next: number;
	private busy = false;
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		readonly profiles = new Profiles(),
		readonly now = Date.now,
	) {
		this.next = now() + 20000;
		this.creators = new Creators(store, tools);
		this.signals = new CreatorSignals(store);
		this.watcher = new LiveWatcher(
			{
				profiles: () =>
					this.creators
						.all()
						.map((c) => this.profile(c.id))
						.filter((p): p is LiveWatchProfile => !!p),
				isLive: async (url, signal) => {
					signal.throwIfAborted();
					if (verificationLiveAutomation(store, url))
						return store.get("internal.verificationLiveOnline", true);
					const result = await profiles.liveShared(url);
					signal.throwIfAborted();
					return result.live;
				},
				clearSkip: (id) => {
					const creator = store.entity(id);
					if (creator)
						store.saveEntity({
							...creator,
							data: { ...creator.data, skip_stream: false },
							updatedAt: Date.now(),
						});
				},
			},
			{
				active: (id) => !!activeFor(store, id),
				resuming: () => false,
				full: (url) =>
					store
						.jobs()
						.some(
							(j) =>
								j.kind === "live" &&
								j.source === url &&
								["queued", "running"].includes(j.state),
						) ||
					store
						.jobs()
						.filter((j) => j.kind === "live" && ["queued", "running"].includes(j.state))
						.length >= 4,
				preflight: async (_profile, url, signal) => {
					if (verificationLiveAutomation(store, url)) return;
					await new AIClient(store).requireReady();
					await resolveLive(new Media(tools), url, 720, signal);
				},
				start: async (profile, url, signal) => {
					signal.throwIfAborted();
					const options = new Jobs(store, new Templates(store)).options({
						creatorId: profile.id,
					});
					store.createJob(url, "live", options, profile.name);
					this.creators.log(
						profile.id,
						"Live stream detected: recording started automatically",
					);
				},
				failed: (id, error) =>
					this.creators.log(id, `Auto-record check failed: ${String(error).slice(-150)}`),
			},
		);
	}
	private profile(id: string): LiveWatchProfile | null {
		const c = this.creators.get(id);
		if (!c) return null;
		return {
			id: c.id,
			name: c.name,
			channel: c.channel,
			channels: c.channels,
			autoWatch: !!c.auto_watch,
			skipStream: !!c.skip_stream,
		};
	}
	async tick(signal: AbortSignal) {
		if (this.busy) return;
		const changes = this.signals.pending();
		if (!changes.length && this.now() < this.next) return;
		this.busy = true;
		try {
			for (const change of changes) {
				if (change.settingsChanged && !change.deleted)
					followCampaign(this.store, change.creatorId);
				const p = this.profile(change.creatorId);
				if (change.checkLive && p) await this.watcher.check(p, signal);
				this.signals.acknowledge(change);
			}
			if (this.now() < this.next) return;
			this.next =
				this.now() +
				(this.store.jobs().some((j) => verificationLiveAutomation(this.store, j.source))
					? 3000
					: 120000);
			for (const job of this.store.jobs()) {
				if (job.kind !== "live" || job.state !== "running" || !job.options.creatorId)
					continue;
				const live = verificationLiveAutomation(this.store, job.source)
					? { live: this.store.get("internal.verificationLiveOnline", true) }
					: await this.profiles.liveShared(job.source, true);
				signal.throwIfAborted();
				if (live.live) continue;
				this.store.db
					.query(
						"INSERT INTO live_commands(id,job_id,kind,state) SELECT ?,?,'stop','queued' WHERE NOT EXISTS(SELECT 1 FROM live_commands WHERE job_id=? AND kind='stop' AND state='queued')",
					)
					.run(crypto.randomUUID(), job.id, job.id);
			}

			await this.watcher.round(signal);
		} finally {
			this.busy = false;
		}
	}
}
