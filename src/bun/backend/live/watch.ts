import { AIClient } from "../ai";
import { CreatorSignals, Creators } from "../creators";
import { Jobs } from "../jobs";
import { Media } from "../media";
import { Profiles } from "../profiles";
import type { Store } from "../store";
import { Templates } from "../templates";
import type { Tools } from "../tools";
import { normalizeLiveUrl, resolveLive } from "./resolve";
import { activeFor, followCampaign } from "./clips";

export { normalizeLiveUrl } from "./resolve";

export interface LiveWatchProfile {
	id: string;
	name: string;
	channel: string;
	channels: Record<string, string>;
	autoWatch: boolean;
	skipStream: boolean;
}

export interface LiveWatchData {
	profiles(): LiveWatchProfile[];
	isLive(url: string, signal: AbortSignal): Promise<boolean>;
	clearSkip(id: string): void;
}

export interface WatchActions {
	active(creatorId: string): boolean;
	resuming(creatorId: string): boolean;
	full(url: string): boolean;
	preflight(profile: LiveWatchProfile, url: string, signal: AbortSignal): Promise<void>;
	start(profile: LiveWatchProfile, url: string, signal: AbortSignal): Promise<void>;
	failed(creatorId: string, error: unknown): void;
}

export class StartBackoff {
	private failures = new Map<string, { at: number; count: number }>();
	constructor(readonly now = Date.now) {}

	fail(url: string) {
		const key = normalizeLiveUrl(url);
		this.failures.set(key, {
			at: this.now(),
			count: (this.failures.get(key)?.count ?? 0) + 1,
		});
	}

	remaining(url: string) {
		const failure = this.failures.get(normalizeLiveUrl(url));
		if (!failure) return 0;
		return Math.max(
			0,
			failure.at +
				Math.min(21_600_000, 600_000 * 2 ** Math.min(6, failure.count - 1)) -
				this.now(),
		);
	}

	clear(url: string) {
		this.failures.delete(normalizeLiveUrl(url));
	}
}

export class LiveWatcher {
	private readonly checking = new Set<string>();

	constructor(
		readonly data: LiveWatchData,
		readonly actions: WatchActions,
		readonly backoff = new StartBackoff(),
	) {}

	async check(profile: LiveWatchProfile, signal: AbortSignal) {
		if (
			!profile.autoWatch ||
			!profile.channel ||
			this.checking.has(profile.id) ||
			this.actions.active(profile.id) ||
			this.actions.resuming(profile.id)
		)
			return;
		this.checking.add(profile.id);
		try {
			const urls = [
				...new Set(
					[profile.channel, ...Object.values(profile.channels)]
						.filter(Boolean)
						.map(normalizeLiveUrl),
				),
			];
			if (profile.skipStream) {
				for (const url of urls) {
					signal.throwIfAborted();
					if (await this.data.isLive(url, signal)) return;
				}
				this.data.clearSkip(profile.id);
				return;
			}
			for (const url of urls) {
				signal.throwIfAborted();
				if (this.backoff.remaining(url) || this.actions.full(url)) continue;
				if (!(await this.data.isLive(url, signal))) continue;
				await this.actions.preflight(profile, url, signal);
				signal.throwIfAborted();
				if (this.actions.active(profile.id) || this.actions.full(url)) return;
				try {
					await this.actions.start(profile, url, signal);
					this.backoff.clear(url);
				} catch (error) {
					if (!signal.aborted) this.backoff.fail(url);
					throw error;
				}
				return;
			}
		} catch (error) {
			if (!signal.aborted) this.actions.failed(profile.id, error);
		} finally {
			this.checking.delete(profile.id);
		}
	}

	async round(signal: AbortSignal) {
		for (const profile of this.data.profiles()) {
			signal.throwIfAborted();
			await this.check(profile, signal);
		}
	}
}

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
				full: (url) => {
					const liveJobs = store
						.jobs()
						.filter((j) => j.kind === "live" && ["queued", "running"].includes(j.state));
					return liveJobs.some((j) => j.source === url) || liveJobs.length >= 4;
				},
				preflight: async (_profile, url, signal) => {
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
			this.next = this.now() + 120000;
			for (const job of this.store.jobs()) {
				if (job.kind !== "live" || job.state !== "running" || !job.options.creatorId)
					continue;
				const live = await this.profiles.liveShared(job.source, true);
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
