import { use, useSyncExternalStore } from "react";

/* Small request cache for RPC reads, so screens load data without effects.
   - useResource suspends until the first answer (use with Suspense).
   - useLive never suspends: it returns the last answer and refreshes in the
     background after invalidation, like stale-while-revalidate.
   Keys starting with "snapshot:" are invalidated on every backend change. */
type Entry = {
	promise: Promise<unknown>;
	value?: unknown;
	error?: unknown;
	pending: boolean;
	settled: boolean;
	stale: boolean;
};
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
let version = 0;
const notify = () => {
	version += 1;
	listeners.forEach((listener) => listener());
};
const start = <T>(key: string, loader: () => Promise<T>, previous?: Entry): Entry => {
	const entry: Entry = {
		promise: Promise.resolve(),
		value: previous?.value,
		pending: true,
		settled: previous?.settled ?? false,
		stale: false,
	};
	entry.promise = loader().then(
		(value) => {
			entry.value = value;
			entry.error = undefined;
			entry.pending = false;
			entry.settled = true;
			notify();
			return value;
		},
		(error) => {
			entry.error = error;
			entry.pending = false;
			entry.settled = true;
			notify();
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
	let changed = false;
	for (const [key, entry] of cache)
		if (key.startsWith(prefix)) {
			entry.stale = true;
			changed = true;
		}
	if (changed) notify();
};
export const dropResource = (key: string) => {
	cache.delete(key);
	notify();
};
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};
const getVersion = () => version;

export const useResource = <T>(key: string, loader: () => Promise<T>): T => {
	useSyncExternalStore(subscribe, getVersion, getVersion);
	const entry = ensure(key, loader);
	if (entry.settled && entry.error === undefined) return entry.value as T;
	return use(entry.promise as Promise<T>);
};

export type Live<T> = { data: T | undefined; error: string; loading: boolean };
export const useLive = <T>(key: string | null, loader: () => Promise<T>): Live<T> => {
	useSyncExternalStore(subscribe, getVersion, getVersion);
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
