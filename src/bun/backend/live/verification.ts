import type { Store } from "../store";

/** Only the existing packaged verifier may substitute a loopback HLS input. */
export const verificationLiveSource = (store: Store, source: string) => {
	const directory = process.env.CUTSY_VERIFY_UI_DIRECTORY;
	if (
		!directory?.startsWith("/private/tmp/cutsy-ui-review/run-") ||
		store.root !== `${directory}/data` ||
		!process.env.CUTSY_VERIFY_REPORT_URL
	)
		return null;
	const expected = store.get<string>("internal.verificationLiveSource", "");
	if (source !== expected && source !== store.get("internal.verificationLiveChannel", ""))
		return null;
	const url = new URL(expected);
	if (
		url.protocol !== "http:" ||
		url.hostname !== "127.0.0.1" ||
		url.pathname !== "/live.m3u8"
	)
		return null;
	if (
		url.protocol !== "http:" ||
		url.hostname !== "127.0.0.1" ||
		url.pathname !== "/live.m3u8" ||
		url.username ||
		url.password
	)
		return null;
	return expected;
};

/** Deterministic analysis inputs restricted to the isolated local HLS verifier. */
export const verificationLiveAutomation = (store: Store, source: string) =>
	!!verificationLiveSource(store, source) &&
	store.get("internal.verificationLiveAutomation", false);
