import { join } from "node:path";

/** Opt-in limits for credentialed packaged smoke tests, never enabled in normal use. */
export function verificationFetch(root: string): typeof fetch | undefined {
	if (process.env.CUTSY_VERIFY_LIVE_AI !== "gemini") return undefined;
	if (!root.startsWith("/private/tmp/cutsy-"))
		throw new Error("Live verification requires an isolated workspace");
	let stopped = false;
	const calls: { status: number; path: string; time: string }[] = [];
	return (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(String(input));
		if (stopped || calls.length >= 6)
			throw new Error("Live verification network budget stopped");
		if (url.origin !== "https://generativelanguage.googleapis.com")
			throw new Error("Live verification only permits Google Gemini");
		const response = await fetch(input, { ...init, redirect: "error" });
		calls.push({
			status: response.status,
			path: url.pathname,
			time: new Date().toISOString(),
		});
		stopped = response.status === 429 || response.status === 402 || calls.length >= 6;
		await Bun.write(
			join(root, "live-ai-requests.json"),
			JSON.stringify({ calls, stopped }, null, 2),
		);
		return response;
	}) as typeof fetch;
}
