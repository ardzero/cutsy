import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isIP } from "node:net";
export const publicAddress = (address: string) => {
	if (isIP(address) === 4) {
		const [a = 0, b = 0, c = 0] = address.split(".").map(Number);
		return !(
			a === 0 ||
			a === 10 ||
			a === 127 ||
			a >= 224 ||
			(a === 100 && b >= 64 && b <= 127) ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && (b === 168 || b === 0 || (b === 0 && c === 2))) ||
			(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
			(a === 203 && b === 0 && c === 113)
		);
	}
	if (isIP(address) !== 6) return false;
	return (
		/^[23][0-9a-f]{3}:/i.test(address) && !address.toLowerCase().startsWith("2001:db8:")
	);
};
/** DNS is checked and the chosen address pinned for the TLS connection. No redirects. */
export const remoteBytes = async (
	value: string,
	limit: number,
	signal: AbortSignal,
): Promise<{ bytes: Buffer; type: string }> => {
	signal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
	const url = new URL(value);
	if (url.protocol !== "https:" || url.username || url.password || url.port)
		throw new Error("Use a public HTTPS resource");
	const hostname = url.hostname.replace(/^\[|\]$/g, "");
	const addresses = await lookup(hostname, { all: true });
	signal.throwIfAborted();
	if (!addresses.length || addresses.some((item) => !publicAddress(item.address)))
		throw new Error("Private addresses are not allowed");
	const chosen = addresses[0]!;
	return new Promise((resolve, reject) => {
		const request = get(
			url,
			{
				signal,
				timeout: 8000,
				headers: { "User-Agent": "Mozilla/5.0" },
				lookup: (_host, _options, callback) =>
					callback(null, [{ address: chosen.address, family: chosen.family }]),
			},
			(response) => {
				if (response.statusCode !== 200) {
					response.destroy();
					reject(new Error("Remote resource unavailable"));
					return;
				}
				if (Number(response.headers["content-length"] ?? 0) > limit) {
					response.destroy();
					reject(new Error("Remote resource too large"));
					return;
				}
				const chunks: Buffer[] = [];
				let size = 0;
				response.on("data", (chunk: Buffer) => {
					size += chunk.length;
					if (size > limit) {
						response.destroy(new Error("Remote resource too large"));
						return;
					}
					chunks.push(chunk);
				});
				response.on("error", reject);
				response.on("end", () =>
					resolve({
						bytes: Buffer.concat(chunks),
						type: String(response.headers["content-type"] ?? "")
							.split(";")[0]!
							.trim(),
					}),
				);
			},
		);
		request.on("timeout", () => request.destroy(new Error("Remote resource timed out")));
		request.on("error", reject);
	});
};
export const remoteImage = async (url: string, signal: AbortSignal) => {
	const result = await remoteBytes(url, 600000, signal);
	signal.throwIfAborted();
	const bytes = result.bytes;
	const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
	const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
	const webp =
		bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
	if (!(
		(result.type === "image/jpeg" && jpeg) ||
		(result.type === "image/png" && png) ||
		(result.type === "image/webp" && webp)
	))
		throw new Error("Unsupported artwork type");
	return `data:${result.type};base64,${bytes.toString("base64")}`;
};
