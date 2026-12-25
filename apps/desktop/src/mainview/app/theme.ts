import { useCallback, useSyncExternalStore } from "react";

const query = "(prefers-color-scheme: dark)";
const subscribeScheme = (listener: () => void) => {
	const media = window.matchMedia(query);
	media.addEventListener("change", listener);
	return () => media.removeEventListener("change", listener);
};
const prefersDark = () => window.matchMedia(query).matches;

export const DEFAULT_TRANSLUCENCY = 50;

/* Glassrune maps translucency 0..100 to a background opacity of 1..0.05. */
export const opacityFor = (translucency: number) =>
	String(1 - (Math.min(100, Math.max(0, translucency)) / 100) * 0.95);

/* Applies theme, translucency and reduced transparency to the document root.
   Returns a ref callback so it runs on mount and whenever the inputs change. */
export const useThemeSync = (settings: Record<string, unknown> | undefined) => {
	const dark = useSyncExternalStore(subscribeScheme, prefersDark, () => true);
	const chosen = String(settings?.theme ?? "system");
	const theme =
		chosen === "light" || chosen === "dark" ? chosen : dark ? "dark" : "light";
	const translucency = Number(settings?.translucency ?? DEFAULT_TRANSLUCENCY);
	const solid = Boolean(settings?.reduceTransparency);
	return useCallback(
		(node: HTMLElement | null) => {
			if (!node) return;
			const root = document.documentElement;
			root.dataset.theme = theme;
			root.dataset.solid = String(solid);
			root.style.setProperty("--bg-opacity", solid ? "1" : opacityFor(translucency));
		},
		[theme, translucency, solid],
	);
};
