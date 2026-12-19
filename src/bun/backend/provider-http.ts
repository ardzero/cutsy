import { request } from "node:https";
import { Readable } from "node:stream";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
export const pictureHosts = [
	"yt3.googleusercontent.com",
	"yt3.ggpht.com",
	"static-cdn.jtvnw.net",
	"files.kick.com",
	"crusercontent.com",
];
const hosts = [
	...pictureHosts,
	"youtube.com",
	"www.youtube.com",
	"m.youtube.com",
	"twitch.tv",
	"www.twitch.tv",
	"m.twitch.tv",
	"kick.com",
	"gql.twitch.tv",
	"contentrewards.com",
];
export const publicAddress = (address: string): boolean => {
	if (isIP(address) === 4) {
		const [a, b] = address.split(".").map(Number) as [number, number];
		return (
			a !== 0 &&
			a !== 10 &&
			a !== 127 &&
			a < 224 &&
			!(a === 169 && b === 254) &&
			!(a === 172 && b >= 16 && b <= 31) &&
			!(a === 192 && (b === 168 || b === 0)) &&
			!(a === 100 && b >= 64 && b <= 127) &&
			!(a === 198 && (b === 18 || b === 19))
		);
	}
	return (
		isIP(address) === 6 &&
		/^2[0-9a-f]{3}:/i.test(address) &&
		!/^2001:(?:db8|0):/i.test(address)
	);
};
export const providerUrl = (raw: string, allowed = hosts): URL => {
	const url = new URL(raw);
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		(url.port && url.port !== "443") ||
		!allowed.includes(url.hostname)
	)
		throw new Error("Provider address is not allowed");
	return url;
};
export class ProviderStatusError extends Error {
	constructor(readonly status: number) {
		super(`Provider returned ${status}`);
	}
}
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
		allowed = hosts,
	): Promise<{ bytes: Uint8Array; type: string }> {
		const signal = AbortSignal.timeout(10_000);
		let url = providerUrl(raw, allowed);
		for (let hop = 0; hop < 5; hop++) {
			const addresses = await this.resolve(url.hostname);
			if (!addresses.length || addresses.some((a) => !publicAddress(a)))
				throw new Error("Private provider address rejected");
			const options = { ...init, redirect: "manual" as const, signal };
			const response = this.fetcher
				? await this.fetcher(url, options)
				: await new Promise<Response>((resolve, reject) => {
						const address = addresses[0]!;
						const req = request(
							url,
							{
								method: init.method || "GET",
								headers: Object.fromEntries(new Headers(init.headers)),
								signal,
								lookup: (_host, _options, callback) =>
									_options.all
										? callback(null, [{ address, family: isIP(address) }])
										: callback(null, address, isIP(address)),
							},
							(res) => {
								const headers = new Headers();
								for (const [key, value] of Object.entries(res.headers))
									if (value !== undefined)
										headers.set(key, Array.isArray(value) ? value.join(", ") : value);
								resolve(
									new Response(
										Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>,
										{ status: res.statusCode || 500, headers },
									),
								);
							},
						);
						req.on("error", reject);
						req.end(typeof init.body === "string" ? init.body : undefined);
					});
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
			if (!response.ok) {
				await response.body?.cancel();
				throw new ProviderStatusError(response.status);
			}
			if (Number(response.headers.get("content-length")) > limit) {
				await response.body?.cancel();
				throw new Error("Provider response too large");
			}
			const reader = response.body?.getReader();
			const chunks: Uint8Array[] = [];
			let size = 0;
			if (reader)
				try {
					for (;;) {
						const { done, value } = await reader.read();
						if (done) break;
						size += value.length;
						if (size > limit) throw new Error("Provider response too large");
						chunks.push(value);
					}
				} finally {
					await reader.cancel();
				}
			const bytes = new Uint8Array(size);
			let offset = 0;
			for (const chunk of chunks) {
				bytes.set(chunk, offset);
				offset += chunk.length;
			}
			return {
				bytes,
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
		const type =
			bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
				? "image/jpeg"
				: Buffer.from(bytes.subarray(0, 8)).equals(
							Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
					  )
					? "image/png"
					: Buffer.from(bytes.subarray(0, 4)).toString() === "RIFF" &&
						  Buffer.from(bytes.subarray(8, 12)).toString() === "WEBP"
						? "image/webp"
						: "";
		if (!type) throw new Error("Invalid image content");
		return { type, data: Buffer.from(bytes).toString("base64") };
	}
}
