import { QueryClient, notifyManager, useQuery } from "@tanstack/react-query";

const UNDEFINED = Symbol("undefined");

notifyManager.setScheduler((callback) => queueMicrotask(callback));

export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			retry: false,
			staleTime: Number.POSITIVE_INFINITY,
			gcTime: 10 * 60_000,
			refetchOnWindowFocus: false,
			refetchOnReconnect: false,
		},
	},
});

// Coalesce invalidations that arrive while a query is already in-flight into a single follow-up fetch.
const dirtyWhileFetching = new Set<string>();
queryClient.getQueryCache().subscribe((event) => {
	if (event.type !== "updated") return;
	if (event.action.type !== "success" && event.action.type !== "error") return;
	const key = event.query.queryKey[0];
	if (typeof key !== "string" || !dirtyWhileFetching.delete(key)) return;
	void queryClient.invalidateQueries({ queryKey: [key], exact: true });
});

export const invalidateResources = (prefix: string) => {
	for (const query of queryClient.getQueryCache().getAll()) {
		const key = query.queryKey[0];
		if (typeof key !== "string" || !key.startsWith(prefix)) continue;
		if (query.state.fetchStatus === "fetching") {
			dirtyWhileFetching.add(key);
			continue;
		}
		void queryClient.invalidateQueries({ queryKey: [key], exact: true });
	}
};

export const dropResource = (key: string) => {
	dirtyWhileFetching.delete(key);
	queryClient.removeQueries({ queryKey: [key], exact: true });
};

export type Live<T> = { data: T | undefined; error: string; loading: boolean };

export const useLive = <T>(key: string | null, loader: () => Promise<T>): Live<T> => {
	// Pass queryClient directly so standalone tests and hooks work without requiring a wrapping provider.
	const query = useQuery<T | typeof UNDEFINED>(
		{
			queryKey: [key ?? "__cutsy_disabled__"],
			queryFn: async () => {
				const value = await loader();
				return value === undefined ? UNDEFINED : value;
			},
			enabled: key !== null,
		},
		queryClient,
	);
	if (!key) return { data: undefined, error: "", loading: false };
	return {
		data: query.data === UNDEFINED ? undefined : query.data,
		error:
			query.error == null
				? ""
				: query.error instanceof Error
					? query.error.message
					: String(query.error),
		loading: query.isFetching,
	};
};
