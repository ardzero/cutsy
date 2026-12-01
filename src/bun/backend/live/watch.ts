import {
	StartBackoff,
	normalizeLiveUrl,
	type LiveWatchData,
	type LiveWatchProfile,
} from "./watch-policy";

export interface WatchActions {
	active(creatorId: string): boolean;
	resuming(creatorId: string): boolean;
	full(url: string): boolean;
	preflight(profile: LiveWatchProfile, url: string, signal: AbortSignal): Promise<void>;
	start(profile: LiveWatchProfile, url: string, signal: AbortSignal): Promise<void>;
	failed(creatorId: string, error: unknown): void;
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
