import { request } from "node:https";
import { Readable } from "node:stream";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { artworkType } from "./artwork";
import { publicAddress } from "./media/helpers";
import { trimOldest, withTimeout } from "./util";

export { publicAddress } from "./media/helpers";
export const pictureHosts =
	"yt3.googleusercontent.com yt3.ggpht.com static-cdn.jtvnw.net files.kick.com crusercontent.com".split(
		" ",
	);
const hosts = [
	...pictureHosts,
	..."youtube.com www.youtube.com m.youtube.com twitch.tv www.twitch.tv m.twitch.tv kick.com gql.twitch.tv contentrewards.com".split(
		" ",
	),
];

export const providerUrl = (raw: string, allowed: string[] | null = hosts): URL => {
	const url = new URL(raw);
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		(url.port && url.port !== "443") ||
		(allowed !== null && !allowed.includes(url.hostname))
	)
		throw new Error("Provider address is not allowed");
	return url;
};

export class ProviderStatusError extends Error {
	constructor(readonly status: number) {
		super(`Provider returned ${status}`);
	}
}

/** Request over TLS to an address that was already checked, so DNS cannot change underneath. */
const pinnedFetch = (
	url: URL,
	address: string,
	init: RequestInit & { signal: AbortSignal },
) =>
	new Promise<Response>((resolve, reject) => {
		const family = isIP(address);
		const req = request(
			url,
			{
				method: init.method || "GET",
				headers: Object.fromEntries(new Headers(init.headers)),
				signal: init.signal,
				lookup: (_host, options, cb) =>
					options.all ? cb(null, [{ address, family }]) : cb(null, address, family),
			},
			(res) => {
				const headers = new Headers();
				for (const [key, value] of Object.entries(res.headers))
					if (value !== undefined) headers.set(key, [value].flat().join(", "));
				const body = Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>;
				resolve(new Response(body, { status: res.statusCode || 500, headers }));
			},
		);
		req.on("error", reject);
		req.end(typeof init.body === "string" ? init.body : undefined);
	});

export class ProviderHTTP {
	constructor(
		readonly fetcher?: typeof fetch,
		readonly resolve = async (host: string) =>
			(await lookup(host, { all: true })).map((x) => x.address),
	) {}

	async get(
		raw: string,
		init: RequestInit = {},
		limit = 3_000_000,
		allowed: string[] | null = hosts,
		maxHops = 5,
	): Promise<{ bytes: Uint8Array; type: string }> {
		const signal = withTimeout(10_000, init.signal);
		let url = providerUrl(raw, allowed);
		for (let hop = 0; hop < maxHops; hop++) {
			const addresses = await this.resolve(url.hostname);
			if (!addresses.length || addresses.some((a) => !publicAddress(a)))
				throw new Error("Private provider address rejected");
			const options = { ...init, redirect: "manual" as const, signal };
			const response = this.fetcher
				? await this.fetcher(url, options)
				: await pinnedFetch(url, addresses[0]!, options);
			if ([301, 302, 303, 307, 308].includes(response.status)) {
				await response.body?.cancel();
				if (init.method && init.method !== "GET")
					throw new Error("Provider POST redirect rejected");
				url = providerUrl(
					new URL(response.headers.get("location") || "", url).href,
					allowed,
				);
				continue;
			}
			const tooLarge = Number(response.headers.get("content-length")) > limit;
			if (!response.ok || tooLarge) {
				await response.body?.cancel();
				throw response.ok
					? new Error("Provider response too large")
					: new ProviderStatusError(response.status);
			}
			const chunks: Uint8Array[] = [];
			let size = 0;
			for await (const chunk of response.body ?? []) {
				size += chunk.length;
				if (size > limit) throw new Error("Provider response too large");
				chunks.push(chunk);
			}
			return {
				bytes: Buffer.concat(chunks, size),
				type: response.headers.get("content-type")?.split(";")[0]?.trim() || "",
			};
		}
		throw new Error("Too many provider redirects");
	}

	async text(url: string) {
		return new TextDecoder().decode((await this.get(url)).bytes);
	}

	async json<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
		return JSON.parse(new TextDecoder().decode((await this.get(url, init)).bytes)) as T;
	}

	async gql<T = Record<string, unknown>>(
		query: string,
		variables: Record<string, unknown>,
	): Promise<T> {
		const result = await this.json<{ errors?: unknown; data?: T }>(
			"https://gql.twitch.tv/gql",
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Client-ID": "kimne78kx3ncx6brgo4mv6wki5h1ko",
				},
				body: JSON.stringify({ query, variables }),
			},
		);
		if (result.errors && !result.data) throw new Error("Twitch lookup failed");
		return (result.data ?? {}) as T;
	}

	async image(url: string, limit = 600_000) {
		providerUrl(url, pictureHosts);
		const { bytes } = await this.get(
			url,
			{ headers: { Accept: "image/*" } },
			limit,
			pictureHosts,
		);
		const type = artworkType(bytes);
		if (!["image/jpeg", "image/png", "image/webp"].includes(type))
			throw new Error("Invalid image content");
		return { type, data: Buffer.from(bytes).toString("base64") };
	}
}

export class ProviderRequests {
	private requests = new Map<string, number[]>();
	private lookups = 0;
	constructor(readonly now = Date.now) {}

	check(key: string, limit: number, window: number) {
		const now = this.now();
		const times = (this.requests.get(key) || []).filter((at) => now - at < window);
		if (times.length >= limit) throw Error("Too many requests at once. Wait a moment.");
		times.push(now);
		this.requests.set(key, times);
	}

	async lookup<T>(task: () => Promise<T>): Promise<T> {
		if (this.lookups >= 16)
			throw Error(
				"Lots of people are looking things up right now. Try again in a few seconds.",
			);
		this.lookups++;
		try {
			return await task();
		} finally {
			this.lookups--;
		}
	}
}

export class ProviderCache {
	private values = new Map<string, { at: number; value: unknown }>();
	private pending = new Map<string, Promise<unknown>>();
	constructor(
		readonly now = Date.now,
		readonly capacity = 400,
	) {}

	peek<T>(key: string): T | undefined {
		return structuredClone(this.values.get(key)?.value) as T | undefined;
	}

	put(key: string, value: unknown, ttlAge = 0) {
		this.values.delete(key);
		this.values.set(key, { at: this.now() - ttlAge, value: structuredClone(value) });
		trimOldest(this.values, this.capacity);
	}

	clear(key: string) {
		this.values.delete(key);
	}

	async shared<T>(
		key: string,
		ttl: number,
		load: () => Promise<T>,
		stale = false,
	): Promise<T> {
		const old = this.values.get(key);
		if (old && this.now() - old.at < ttl) return structuredClone(old.value) as T;
		let task = this.pending.get(key) as Promise<T> | undefined;
		if (!task) {
			task = Promise.resolve()
				.then(load)
				.then((value) => {
					this.put(key, value);
					return value;
				})
				.catch((error) => {
					if (old) return old.value as T;
					throw error;
				})
				.finally(() => this.pending.delete(key));
			this.pending.set(key, task);
		}
		if (old && stale) {
			void task.catch(() => {});
			return structuredClone(old.value) as T;
		}
		return structuredClone(await task);
	}
}
