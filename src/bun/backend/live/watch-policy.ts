import { validateSourceUrl } from "../media";

/** B5 supplies profile lookup and persistence through this small boundary. */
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
export const normalizeLiveUrl = (input: string) => {
	const url = new URL(
		validateSourceUrl(input.includes("://") ? input : `https://${input}`),
	);
	if (
		(url.hostname === "youtube.com" || url.hostname === "www.youtube.com") &&
		/^\/(?:@[^/?#]+|channel\/[^/?#]+|c\/[^/?#]+)\/?$/.test(url.pathname)
	) {
		url.pathname = url.pathname.replace(/\/$/, "") + "/live";
		url.search = "";
		url.hash = "";
	}
	return url.href;
};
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
