// Where releases live. Electrobun builds bake one channel in ("stable" or "canary"); Cutsy
// calls canary "nightly". The app reads these to switch channels and file bug reports.
export const REPO = "https://github.com/nexzenhq/cutsy";
export const SITE = "https://cutsy.nexzen.sh";
export const DOCS_URL = `${SITE}/docs`;
export const WHATS_NEW_URL = `${SITE}/whats-new`;

export const RELEASE_CHANNELS = {
	stable: { build: "stable", url: `${REPO}/releases/latest/download` },
	nightly: { build: "canary", url: `${REPO}/releases/download/nightly` },
} as const;

export type ReleaseChannel = keyof typeof RELEASE_CHANNELS;

/** Maps an Electrobun build channel to Cutsy's name for it; dev builds have none. */
export const releaseChannelOf = (build: string): ReleaseChannel | null =>
	build === "stable" ? "stable" : build === "canary" ? "nightly" : null;

export const newIssueURL = (title: string, body: string) =>
	`${REPO}/issues/new?${new URLSearchParams({ labels: "bug", title, body })}`;
