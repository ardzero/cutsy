import { createServer } from "node:http";
import { connect } from "node:net";
import { lookup } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { providerUrl, publicAddress } from "./provider-http";
import { run } from "./process";
import type { Tools } from "./tools";
const metadataHosts = [
	"youtube.com",
	"www.youtube.com",
	"m.youtube.com",
	"youtu.be",
	"youtubei.googleapis.com",
	"www.youtube-nocookie.com",
	"gql.twitch.tv",
	"www.twitch.tv",
	"twitch.tv",
	"kick.com",
	"www.kick.com",
];
// Every HTTPS tunnel is separately checked and pinned. The downloader never connects directly.
export const metadataProxy = async (signal: AbortSignal) => {
	const password = randomBytes(24).toString("hex");
	const sockets = new Set<import("node:stream").Duplex>();
	let transferred = 0;
	const server = createServer((_req, res) => {
		res.writeHead(403);
		res.end();
	});
	server.on("connect", async (req, client, head) => {
		client.on("error", () => {});
		if (sockets.size >= 32) {
			client.destroy();
			return;
		}
		sockets.add(client);
		client.once("close", () => sockets.delete(client));
		try {
			if (
				req.headers["proxy-authorization"] !==
				`Basic ${Buffer.from(`cutsy:${password}`).toString("base64")}`
			)
				throw Error("Unauthorized");
			const url = providerUrl(`https://${req.url}`, metadataHosts);
			if (url.port && url.port !== "443") throw Error("Bad port");
			const addresses = await lookup(url.hostname, { all: true });
			if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
				throw Error("Private address");
			signal.throwIfAborted();
			const upstream = connect({ host: addresses[0]!.address, port: 443 });
			sockets.add(upstream);
			upstream.once("close", () => sockets.delete(upstream));
			const limit = (chunk: Buffer) => {
				transferred += chunk.length;
				if (transferred > 8_000_000) {
					client.destroy();
					upstream.destroy();
				}
			};
			upstream.on("data", limit);
			client.on("data", limit);
			upstream.on("error", () => client.destroy());
			client.on("error", () => upstream.destroy());
			client.once("close", () => upstream.destroy());
			upstream.setTimeout(10_000, () => upstream.destroy());
			if ("setTimeout" in client)
				(client as import("node:net").Socket).setTimeout(10_000, () => client.destroy());
			upstream.once("connect", () => {
				client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
				if (head.length) upstream.write(head);
				client.pipe(upstream);
				upstream.pipe(client);
			});
		} catch {
			client.destroy();
		}
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const stop = () => {
		for (const socket of sockets) socket.destroy();
		server.close();
	};
	signal.addEventListener("abort", stop, { once: true });
	const address = server.address();
	if (!address || typeof address === "string") throw Error("Proxy unavailable");
	return {
		url: `http://cutsy:${password}@127.0.0.1:${address.port}`,
		stop: () => {
			signal.removeEventListener("abort", stop);
			stop();
		},
	};
};
export class ProfileMetadata {
	constructor(
		readonly tools: Tools,
		readonly execute = run,
		readonly proxy = metadataProxy,
	) {}
	async read(
		url: string,
		list = false,
		signal?: AbortSignal,
	): Promise<Record<string, unknown>> {
		providerUrl(url, metadataHosts);
		const deadline = AbortSignal.timeout(30_000),
			combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
		const proxy = await this.proxy(combined);
		try {
			const { stdout } = await this.execute(
				[
					this.tools.path("yt-dlp"),
					"--ignore-config",
					"--proxy",
					proxy.url,
					"--socket-timeout",
					"10",
					"--retries",
					"0",
					"--extractor-retries",
					"0",
					"--skip-download",
					"--no-check-formats",
					"--no-warnings",
					"--dump-single-json",
					...(list ? ["--flat-playlist", "--playlist-end", "30"] : ["--no-playlist"]),
					"--",
					url,
				],
				{ signal: combined, timeout: 30_000, outputLimit: 3_000_001 },
			);
			if (Buffer.byteLength(stdout) > 3_000_000)
				throw Error("Metadata response too large");
			const result = JSON.parse(stdout);
			if (!result || typeof result !== "object" || Array.isArray(result))
				throw Error("Invalid metadata");
			return result;
		} catch {
			throw new Error("Channel metadata unavailable");
		} finally {
			proxy.stop();
		}
	}
}
