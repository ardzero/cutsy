import { useCallback, useSyncExternalStore } from "react";

const resources = new Map<
	string,
	{ value: string; listeners: Set<() => void>; loading: boolean }
>();
export const useMediaResource = (key: string, load: () => Promise<string>) => {
	const resource = resources.get(key) || {
		value: "",
		listeners: new Set<() => void>(),
		loading: false,
	};
	resources.set(key, resource);
	const subscribe = useCallback(
		(listener: () => void) => {
			resource.listeners.add(listener);
			if (!resource.loading && !resource.value) {
				resource.loading = true;
				void load()
					.then((value) => {
						resource.value = value;
						for (const notify of resource.listeners) notify();
					})
					.catch(() => {})
					.finally(() => {
						resource.loading = false;
					});
			}
			return () => {
				resource.listeners.delete(listener);
			};
		},
		[key],
	);
	return useSyncExternalStore(
		subscribe,
		() => resource.value,
		() => "",
	);
};
