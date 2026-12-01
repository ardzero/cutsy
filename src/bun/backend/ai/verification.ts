import { join } from "node:path";

const guards = new Map<string, typeof fetch>();

/** Opt-in limits for credentialed packaged smoke tests, never enabled in normal use. */
export function verificationFetch(root: string): typeof fetch | undefined {
	if (process.env.CUTSY_VERIFY_LIVE_AI !== "gemini") return undefined;
	if (!root.startsWith("/private/tmp/cutsy-"))
		throw new Error("Live verification requires an isolated workspace");
	const requestedCap = Number(process.env.CUTSY_VERIFY_AI_CALL_CAP ?? 6);
	const cap = Number.isInteger(requestedCap)
		? Math.max(1, Math.min(15, requestedCap))
		: 6;
	const cached = guards.get(root);
	if (cached) return cached;
	let attempts = 0;
	let stopped = false;
	const calls: { status: number; path: string; purpose: string; time: string }[] = [];
	const guarded = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		if (request.method !== "GET" && request.method !== "HEAD") {
			const body = await request.clone().json();
			const inspect = (value: unknown): void => {
				if (!value || typeof value !== "object") return;
				for (const [key, child] of Object.entries(value)) {
					if (
						/image/i.test(key) ||
						(typeof child === "string" &&
							(/^image\//i.test(child) || /^(image|input_image)$/i.test(child)))
					)
						throw new Error("Live verification permits transcript and audio only");
					inspect(child);
				}
			};
			inspect(body);
		}
		const url = new URL(request.url);
		if (stopped || attempts >= cap)
			throw new Error("Live verification network budget stopped");
		if (url.origin !== "https://generativelanguage.googleapis.com")
			throw new Error("Live verification only permits Google Gemini");
		attempts++;
		const purpose = request.headers.get("x-cutsy-purpose") ?? "availability";
		request.headers.delete("x-cutsy-purpose");
		const response = await fetch(request, { redirect: "error" });
		calls.push({
			status: response.status,
			purpose,
			path: url.pathname,
			time: new Date().toISOString(),
		});
		stopped =
			[401, 402, 403, 429].includes(response.status) ||
			attempts >= cap ||
			(!response.ok &&
				/quota|billing|RESOURCE_EXHAUSTED/i.test(await response.clone().text()));
		await Bun.write(
			join(root, "live-ai-requests.json"),
			JSON.stringify({ calls, stopped }, null, 2),
		);
		return response;
	}) as typeof fetch;
	guards.set(root, guarded);
	return guarded;
}
