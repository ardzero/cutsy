import { isIP } from "node:net";
import { z } from "zod";
import type { Word } from "../../../shared/model";
import { abortableDelay } from "../ai/helpers";
import { artworkType } from "../artwork";
import { round2 } from "../brain/text";
import { ProviderHTTP } from "../provider-http";

const segmentSchema = z.object({
	utf8: z.string().max(20000).nullish(),
	tOffsetMs: z.coerce.number().finite().nonnegative().optional(),
});
const eventSchema = z.object({
	tStartMs: z.coerce.number().finite().nonnegative().default(0),
	dDurationMs: z.coerce.number().finite().nonnegative().default(0),
	segs: z.array(segmentSchema).max(10000).nullish(),
});
const captionsSchema = z.object({ events: z.array(eventSchema).max(500000).nullish() });
const tracksSchema = z.record(
	z.string(),
	z
		.array(
			z.object({ ext: z.string().optional(), url: z.string().max(16000).optional() }),
		)
		.max(1000),
);
const metadataSchema = z.object({
	language: z.string().max(50).nullish(),
	automatic_captions: tracksSchema.nullish(),
	subtitles: tracksSchema.nullish(),
});

export const captionWords = (value: unknown): Word[] => {
	const data = captionsSchema.parse(value);
	const output: { w: string; s: number }[] = [];
	for (const event of data.events ?? []) {
		const segments = (event.segs ?? []).filter((s) => s.utf8?.trim());
		if (!segments.length) continue;
		const timed = segments.length > 1 || Object.hasOwn(segments[0]!, "tOffsetMs");
		for (const segment of segments) {
			const parts = segment.utf8!.trim().split(/\s+/);
			for (let n = 0; n < parts.length; n++) {
				const word = parts[n]!;
				if (/^[[(].*[\])]$/.test(word) || ["[", "]", "__"].includes(word)) continue;
				const at = timed
					? event.tStartMs + (segment.tOffsetMs ?? 0)
					: event.tStartMs + (event.dDurationMs * n) / Math.max(1, parts.length);
				output.push({ w: [...word].slice(0, 200).join(""), s: round2(at / 1000) });
			}
		}
	}
	output.sort((a, b) => a.s - b.s);
	return output.map((word, i) => ({
		...word,
		e: round2(
			Math.max(word.s + 0.08, Math.min(output[i + 1]?.s ?? word.s + 0.4, word.s + 0.6)),
		),
	}));
};

export const selectSpokenTrack = (value: unknown) => {
	const data = metadataSchema.parse(value);
	const automatic = data.automatic_captions ?? {};
	const language = (data.language ?? "").trim().toLowerCase();
	const base = language.split("-")[0] ?? "";
	const key =
		[`${language}-orig`, language, `${base}-orig`, base].find(
			(c) => c && Object.hasOwn(automatic, c),
		) ?? Object.keys(automatic).find((k) => k.endsWith("-orig"));
	if (!key) return null;
	const track = automatic[key]?.find((t) => t.ext === "json3" && t.url);
	return track?.url ? { url: track.url, language: key.replaceAll("-orig", "") } : null;
};

export const selectEnglishTrack = (value: unknown) => {
	const data = metadataSchema.parse(value);
	for (const group of [data.subtitles ?? {}, data.automatic_captions ?? {}])
		for (const language of ["en", "en-US", "en-GB"]) {
			const track = group[language]?.find((t) => t.ext === "json3" && t.url);
			if (track?.url) return track.url;
		}
	return null;
};

export const isYoutube = (value: string) => {
	try {
		const { hostname } = new URL(value);
		return ["youtube.com", "youtu.be"].some(
			(d) => hostname === d || hostname.endsWith(`.${d}`),
		);
	} catch {
		return false;
	}
};

export const captionURL = (value: string) => {
	const url = new URL(value);
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		url.port ||
		!(url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com"))
	)
		throw new Error("YouTube returned an unsupported subtitle URL");
	return url.toString();
};

export const boundedJSON = async (response: Response, maximum = 40000000) => {
	if (!response.ok) throw new Error(`Subtitle request failed (HTTP ${response.status})`);
	if (!response.body) throw new Error("The subtitle response was empty");
	let size = 0;
	const chunks: Uint8Array[] = [];
	for await (const chunk of response.body) {
		size += chunk.byteLength;
		if (size > maximum) throw new Error("Subtitle response exceeds its size limit");
		chunks.push(chunk);
	}
	return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
};

export const covers = (words: Word[], start: number, end: number) => {
	const inside = words.filter((w) => start <= w.s && w.s <= end);
	const minutes = Math.max(0.5, (end - start) / 60);
	return (
		inside.length >= 25 * minutes &&
		Boolean(inside.length) &&
		inside.at(-1)!.s >= start + 0.85 * (end - start)
	);
};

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
	return (
		isIP(address) === 6 &&
		/^[23][0-9a-f]{3}:/i.test(address) &&
		!address.toLowerCase().startsWith("2001:db8:")
	);
};

let http: ProviderHTTP | undefined;

/** DNS is checked and the chosen address pinned for TLS. Redirects are disabled. */
export const remoteBytes = async (
	value: string,
	limit: number,
	signal: AbortSignal,
): Promise<{ bytes: Buffer; type: string }> => {
	const { bytes, type } = await (http ??= new ProviderHTTP()).get(
		value,
		{ signal, headers: { "User-Agent": "Mozilla/5.0" } },
		limit,
		null,
		1,
	);
	return { bytes: Buffer.from(bytes), type };
};

export const remoteImage = async (url: string, signal: AbortSignal) => {
	const { bytes, type } = await remoteBytes(url, 600000, signal);
	signal.throwIfAborted();
	if (
		artworkType(bytes) !== type ||
		!["image/jpeg", "image/png", "image/webp"].includes(type)
	)
		throw new Error("Unsupported artwork type");
	return `data:${type};base64,${bytes.toString("base64")}`;
};

const botCheck = /not a bot|confirm you.?re not|sign in to confirm(?! your age)/i;
const dataRefused = /HTTP Error 403|403: Forbidden|ffmpeg exited with code 8/i;
const proxyDown =
	/Unable to connect to proxy|ProxyError|Tunnel connection failed|Connection refused/i;
const blockedMsg =
	"YouTube is refusing downloads right now. Import the video file or try a Twitch or Kick link. YouTube links will be tried again in a few minutes.";

export class YoutubeRoutes {
	private refused = new Map<string, number>();
	private pausedUntil = 0;
	private last = "";

	constructor(
		readonly proxies: string[] = [],
		readonly now = Date.now,
		readonly wait = (signal?: AbortSignal) => abortableDelay(3000, signal),
	) {}

	reset() {
		this.refused.clear();
		this.pausedUntil = 0;
	}

	paused() {
		return this.now() < this.pausedUntil;
	}

	noteRefusal(url: string, error: unknown) {
		return (
			isYoutube(url) && (botCheck.test(String(error)) || dataRefused.test(String(error)))
		);
	}

	async run<T>(
		url: string,
		work: (args: string[]) => Promise<T>,
		signal?: AbortSignal,
	): Promise<T> {
		if (!isYoutube(url)) return work([]);
		if (this.paused()) throw new Error(blockedMsg);
		const apps = ["--extractor-args", "youtube:player_client=web_safari,mweb,android_vr"];
		const routes = [
			{ name: "direct", args: [] as string[] },
			{ name: "apps", args: apps },
			...this.proxies.flatMap((proxy, index) => [
				{ name: `via${index}`, args: ["--proxy", proxy] },
				{ name: `via${index}-apps`, args: ["--proxy", proxy, ...apps] },
			]),
		].sort((a, b) => Number(b.name === this.last) - Number(a.name === this.last));
		let tried = 0;
		for (const route of routes) {
			signal?.throwIfAborted();
			if ((this.refused.get(route.name) ?? 0) > this.now()) continue;
			tried++;
			try {
				let value: T;
				try {
					value = await work(route.args);
				} catch (error) {
					signal?.throwIfAborted();
					if (!dataRefused.test(String(error)) || botCheck.test(String(error)))
						throw error;
					await this.wait(signal);
					value = await work(route.args);
				}
				this.last = route.name;
				return value;
			} catch (error) {
				signal?.throwIfAborted();
				if (
					!this.noteRefusal(url, error) &&
					!(route.name.startsWith("via") && proxyDown.test(String(error)))
				)
					throw error;
				this.refused.set(route.name, this.now() + 600000);
			}
		}
		this.pausedUntil = this.now() + (tried ? 600000 : 60000);
		throw new Error(blockedMsg);
	}
}

export const youtubeRoutes = new YoutubeRoutes(
	(process.env.CUTSY_YT_PROXIES || "")
		.split(",")
		.map((v) => v.trim())
		.filter(Boolean),
);

const fft = (real: Float64Array, imag: Float64Array, inverse = false) => {
	const size = real.length;
	for (let i = 1, j = 0; i < size; i++) {
		let bit = size >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			[real[i], real[j]] = [real[j]!, real[i]!];
			[imag[i], imag[j]] = [imag[j]!, imag[i]!];
		}
	}
	for (let width = 2; width <= size; width *= 2) {
		const angle = ((inverse ? 2 : -2) * Math.PI) / width;
		const stepR = Math.cos(angle);
		const stepI = Math.sin(angle);
		for (let start = 0; start < size; start += width) {
			let r = 1;
			let im = 0;
			for (let offset = 0; offset < width / 2; offset++) {
				const a = start + offset;
				const b = a + width / 2;
				const br = real[b]! * r - imag[b]! * im;
				const bi = real[b]! * im + imag[b]! * r;
				real[b] = real[a]! - br;
				imag[b] = imag[a]! - bi;
				real[a] = real[a]! + br;
				imag[a] = imag[a]! + bi;
				const next = r * stepR - im * stepI;
				im = r * stepI + im * stepR;
				r = next;
			}
		}
	}
	if (inverse)
		for (let i = 0; i < size; i++) {
			real[i] = real[i]! / size;
			imag[i] = imag[i]! / size;
		}
};

export const findOffset = (
	full: Int16Array,
	part: Int16Array,
	expected: number,
	search = 20,
) => {
	const n = Math.min(part.length, 30 * 16000);
	const start = Math.max(0, Math.trunc((expected - search) * 16000));
	const hay = full.subarray(start, Math.trunc((expected + search) * 16000) + n);
	let magnitude = 0;
	for (let i = 0; i < n; i++) magnitude += Math.abs(part[i]!);
	if (n < 16000 || hay.length < n || magnitude / Math.max(1, n) < 20) return expected;
	let size = 1;
	while (size <= hay.length + n) size *= 2;
	const ar = new Float64Array(size);
	const ai = new Float64Array(size);
	const br = new Float64Array(size);
	const bi = new Float64Array(size);
	ar.set(hay);
	br.set(part.subarray(0, n));
	fft(ar, ai);
	fft(br, bi);
	for (let i = 0; i < size; i++) {
		const r = ar[i]! * br[i]! + ai[i]! * bi[i]!;
		ai[i] = ai[i]! * br[i]! - ar[i]! * bi[i]!;
		ar[i] = r;
	}
	fft(ar, ai, true);
	let best = 0;
	for (let i = 1; i <= hay.length - n; i++) if (ar[i]! > ar[best]!) best = i;
	return (start + best) / 16000;
};
