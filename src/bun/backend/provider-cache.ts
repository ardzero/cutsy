export class ProviderCache {
	private values = new Map<string, { at: number; value: unknown }>();
	private pending = new Map<string, Promise<unknown>>();
	constructor(
		readonly now = Date.now,
		readonly capacity = 400,
	) {}
	peek<T>(key: string): T | undefined {
		return structuredClone(this.values.get(key)?.value) as T | undefined;
	}
	put(key: string, value: unknown, ttlAge = 0) {
		this.values.set(key, { at: this.now() - ttlAge, value: structuredClone(value) });
		while (this.values.size > this.capacity)
			this.values.delete(this.values.keys().next().value!);
	}
	clear(key: string) {
		this.values.delete(key);
	}
	async shared<T>(
		key: string,
		ttl: number,
		load: () => Promise<T>,
		stale = false,
	): Promise<T> {
		const old = this.values.get(key);
		if (old && this.now() - old.at < ttl) return structuredClone(old.value) as T;
		let task = this.pending.get(key) as Promise<T> | undefined;
		if (!task) {
			task = Promise.resolve()
				.then(load)
				.then((value) => {
					this.values.delete(key);
					this.values.set(key, { at: this.now(), value: structuredClone(value) });
					while (this.values.size > this.capacity)
						this.values.delete(this.values.keys().next().value!);
					return value;
				})
				.catch((error) => {
					if (old) return old.value as T;
					throw error;
				})
				.finally(() => this.pending.delete(key));
			this.pending.set(key, task);
		}
		if (old && stale) {
			void task.catch(() => {});
			return structuredClone(old.value) as T;
		}
		return structuredClone(await task);
	}
}
