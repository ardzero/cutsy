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
	if (source !== expected) return null;
	const url = new URL(source);
	if (
		url.protocol !== "http:" ||
		url.hostname !== "127.0.0.1" ||
		url.pathname !== "/live.m3u8" ||
		url.username ||
		url.password
	)
		return null;
	return source;
};
