export class ProviderRequests {
	private requests = new Map<string, number[]>();
	private lookups = 0;
	constructor(readonly now = Date.now) {}
	check(key: string, limit: number, window: number) {
		const now = this.now(),
			times = (this.requests.get(key) || []).filter((at) => now - at < window);
		if (times.length >= limit) throw Error("Too many requests at once. Wait a moment.");
		times.push(now);
		this.requests.set(key, times);
	}
	async lookup<T>(task: () => Promise<T>): Promise<T> {
		if (this.lookups >= 16)
			throw Error(
				"Lots of people are looking things up right now. Try again in a few seconds.",
			);
		this.lookups++;
		try {
			return await task();
		} finally {
			this.lookups--;
		}
	}
}
