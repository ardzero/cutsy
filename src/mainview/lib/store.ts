import { useStore as useZustandStore } from "zustand";
import { createStore as createZustandStore } from "zustand/vanilla";
import { api } from "./api";
import { invalidateResources } from "./resource";
import type { Action, Snapshot } from "../../shared/model";

/* Thin value-box adapter over Zustand vanilla stores so any value (primitives, null, objects) works uniformly. */
export const createStore = <T>(initial: T) => {
	const box = createZustandStore<{ value: T }>(() => ({ value: initial }));
	return {
		box,
		get: () => box.getState().value,
		set: (next: T | ((current: T) => T)) =>
			box.setState((state) => ({
				value:
					typeof next === "function" ? (next as (current: T) => T)(state.value) : next,
			})),
		subscribe: (listener: () => void) => box.subscribe(() => listener()),
	};
};
export const useStore = <T>(store: ReturnType<typeof createStore<T>>) =>
	useZustandStore(store.box, (state) => state.value);

/* Snapshot of the local workspace, refreshed on every backend change. */
const snapshotStore = createStore<Snapshot | null>(null);
const snapshotErrorStore = createStore("");
let pendingSnapshot: Promise<void> | undefined;
let requested = false;
export const refreshSnapshot = () => {
	requested = true;
	return (pendingSnapshot ??= drainSnapshots());
};
const drainSnapshots = async () => {
	while (requested) {
		requested = false;
		try {
			snapshotStore.set(await api.snapshot());
			snapshotErrorStore.set("");
		} catch (error) {
			snapshotErrorStore.set(error instanceof Error ? error.message : String(error));
		}
	}
	pendingSnapshot = undefined;
};
let started = false;
export const startSnapshot = () => {
	if (started) return;
	started = true;
	// Match the two-minute provider cache. Only mounted discovery views reload.
	window.setInterval(() => invalidateResources("discover:"), 120_000);
	api.onChanged(() => {
		invalidateResources("snapshot:");
		void refreshSnapshot();
	});
	window.addEventListener("focus", () => {
		invalidateResources("snapshot:");
		void refreshSnapshot();
	});
	void refreshSnapshot();
	void api.ready();
};
export const useSnapshot = () => useStore(snapshotStore);
export const useSnapshotError = () => useStore(snapshotErrorStore);
export const getSnapshot = snapshotStore.get;

/* Toasts. */
export type Toast = { id: number; text: string; kind: "info" | "error" | "ok" };
const toastStore = createStore<Toast[]>([]);
let toastId = 0;
export const toast = (text: string, kind: Toast["kind"] = "info") => {
	const id = ++toastId;
	toastStore.set((current) => [...current.slice(-3), { id, text, kind }]);
	setTimeout(
		() => toastStore.set((current) => current.filter((item) => item.id !== id)),
		kind === "error" ? 7000 : 3600,
	);
};
export const dismissToast = (id: number) =>
	toastStore.set((current) => current.filter((item) => item.id !== id));
export const useToasts = () => useStore(toastStore);

export const errorText = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

/* Runs a backend action, refreshes the snapshot and reports failures as a toast. */
export const act = async (action: Action): Promise<unknown> => {
	try {
		const result = await api.action(action);
		await refreshSnapshot();
		return result;
	} catch (error) {
		toast(errorText(error), "error");
		throw error;
	}
};
export const tryAct = async (action: Action) => {
	try {
		return { ok: true as const, data: await act(action) };
	} catch {
		return { ok: false as const };
	}
};

export const runSafe = async <T>(
	task: () => Promise<T>,
	okToast?: string,
	invalidate?: string,
): Promise<T | undefined> => {
	try {
		const result = await task();
		if (invalidate) invalidateResources(invalidate);
		if (okToast) toast(okToast, "ok");
		return result;
	} catch (error) {
		toast(errorText(error), "error");
		return undefined;
	}
};

/* Navigation. */
export type View =
	| "home"
	| "library"
	| "discover"
	| "campaigns"
	| "styles"
	| "settings"
	| "ai"
	| "updates"
	| "creator";
export type Route = { view: View; tab?: string; id?: string };
type Visit = { route: Route; scroll: number };
/* Every page opened so far, so a swipe can go back and forward between them. */
const historyStore = createStore<{ visits: Visit[]; index: number }>({
	visits: [{ route: { view: "home" }, scroll: 0 }],
	index: 0,
});
const mainPanel = () => document.getElementById("main");
const leavePage = () => {
	const { visits, index } = historyStore.get();
	const scroll = mainPanel()?.scrollTop ?? 0;
	return visits.map((visit, at) => (at === index ? { ...visit, scroll } : visit));
};
export const navigate = (route: Route) => {
	const { visits, index } = historyStore.get();
	const { view, id, tab } = visits[index]!.route;
	if (view !== route.view || id !== route.id || tab !== route.tab)
		historyStore.set({
			visits: [...leavePage().slice(0, index + 1), { route, scroll: 0 }],
			index: index + 1,
		});
	mainPanel()?.scrollTo?.(0, 0);
};
export type Step = -1 | 1;
export const canStep = (step: Step) => {
	const { visits, index } = historyStore.get();
	return !!visits[index + step];
};
export const useCanStep = (step: Step) => {
	const { visits, index } = useStore(historyStore);
	return !!visits[index + step];
};
/* Goes one page back or forward and returns to where that page was scrolled. */
export const stepPage = (step: Step) => {
	if (!canStep(step)) return;
	const index = historyStore.get().index + step;
	const visits = leavePage();
	historyStore.set({ visits, index });
	requestAnimationFrame(() => mainPanel()?.scrollTo?.(0, visits[index]!.scroll));
};
export const useRoute = () => {
	const { visits, index } = useStore(historyStore);
	return visits[index]!.route;
};

/* Clip dialog. */
const openClipStore = createStore<string | null>(null);
export const openClip = (clipId: string | null) => openClipStore.set(clipId);
export const useOpenClip = () => useStore(openClipStore);

/* Shell UI state shared across components. */
type ShellState = {
	palette: boolean;
	newStreamer: boolean;
	tour: boolean;
	/* null follows the saved setupDone setting, so setup opens on first launch only. */
	setup: boolean | null;
	collapsed: boolean | null;
	/* null follows the saved width. */
	sidebarWidth: number | null;
};
const shellStore = createStore<ShellState>({
	palette: false,
	newStreamer: false,
	tour: false,
	setup: null,
	collapsed: null,
	sidebarWidth: null,
});
export const setShell = (patch: Partial<ShellState>) =>
	shellStore.set((current) => ({ ...current, ...patch }));
export const useShell = () => useStore(shellStore);
export const getShell = shellStore.get;

/* Opens the first-run setup again from Settings, the sidebar or the command palette. */
export const startSetup = () => setShell({ setup: true, palette: false, tour: false });
