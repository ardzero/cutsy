import { useCallback, useSyncExternalStore } from "react";

type Entry = {
	promise: Promise<unknown>;
	value?: unknown;
	error?: unknown;
	pending: boolean;
	settled: boolean;
	stale: boolean;
	version: number;
};

const cache = new Map<string, Entry>();
const keyListeners = new Map<string, Set<() => void>>();

const notifyKey = (key: string) => {
	const entry = cache.get(key);
	if (entry) entry.version += 1;
	keyListeners.get(key)?.forEach((listener) => listener());
};

const start = <T>(key: string, loader: () => Promise<T>, previous?: Entry): Entry => {
	const entry: Entry = {
		promise: Promise.resolve(),
		value: previous?.value,
		pending: true,
		settled: previous?.settled ?? false,
		stale: false,
		version: (previous?.version ?? 0) + 1,
	};
	entry.promise = loader().then(
		(value) => {
			entry.value = value;
			entry.error = undefined;
			entry.pending = false;
			entry.settled = true;
			notifyKey(key);
			return value;
		},
		(error) => {
			entry.error = error;
			entry.pending = false;
			entry.settled = true;
			notifyKey(key);
			throw error;
		},
	);
	entry.promise.catch(() => {});
	cache.set(key, entry);
	return entry;
};

const ensure = <T>(key: string, loader: () => Promise<T>) => {
	const entry = cache.get(key);
	if (!entry) return start(key, loader);
	if (entry.stale && !entry.pending) return start(key, loader, entry);
	return entry;
};

export const invalidateResources = (prefix: string) => {
	for (const [key, entry] of cache) {
		if (!key.startsWith(prefix)) continue;
		entry.stale = true;
		notifyKey(key);
	}
};

export const dropResource = (key: string) => {
	cache.delete(key);
	keyListeners.get(key)?.forEach((listener) => listener());
};

const useKeyVersion = (key: string | null) => {
	const subscribe = useCallback(
		(listener: () => void) => {
			if (!key) return () => {};
			let set = keyListeners.get(key);
			if (!set) {
				set = new Set();
				keyListeners.set(key, set);
			}
			set.add(listener);
			return () => {
				set?.delete(listener);
				if (set && !set.size) keyListeners.delete(key);
			};
		},
		[key],
	);
	const snapshot = useCallback(() => (key ? (cache.get(key)?.version ?? 0) : 0), [key]);
	useSyncExternalStore(subscribe, snapshot, snapshot);
};

export type Live<T> = { data: T | undefined; error: string; loading: boolean };

export const useLive = <T>(key: string | null, loader: () => Promise<T>): Live<T> => {
	useKeyVersion(key);
	if (!key) return { data: undefined, error: "", loading: false };
	const entry = ensure(key, loader);
	return {
		data: entry.value as T | undefined,
		error:
			entry.error === undefined
				? ""
				: entry.error instanceof Error
					? entry.error.message
					: String(entry.error),
		loading: entry.pending,
	};
};
