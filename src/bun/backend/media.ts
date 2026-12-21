import { mkdirSync, readdirSync, statSync, lstatSync } from "node:fs";
import { z } from "zod";
import { join } from "node:path";
import { run } from "./process";
import { isTwitch, startAdRelay } from "./adskip";
import { PCMLevels, SpeechFrames, readPCM16 } from "./speech";
import { obj } from "./ai";
import {
	boundedJSON,
	captionURL,
	captionWords,
	isYoutube,
	remoteBytes,
	remoteImage,
	selectEnglishTrack,
	selectSpokenTrack,
	youtubeRoutes,
} from "./media/helpers";
import type { Word } from "../../shared/model";
import type { Tools } from "./tools";
import { argv, rethrowAbort, trimOldest, withTimeout } from "./util";

export const validateSourceUrl = (value: string) => {
	const url = new URL(value);
	const host = url.hostname.toLowerCase();
	const allowed = ["youtube.com", "youtu.be", "twitch.tv", "kick.com"];
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		url.port ||
		!allowed.some((domain) => host === domain || host.endsWith(`.${domain}`))
	) {
		throw new Error("Use a YouTube, Twitch or Kick HTTPS link");
	}
	return url.toString();
};
export const metadataThumbnail = (
	data: Record<string, unknown>,
	source: string,
): string => {
	if (typeof data.thumbnail === "string" && data.thumbnail) return data.thumbnail;
	const thumbnails = Array.isArray(data.thumbnails) ? data.thumbnails : [];
	for (const item of [...thumbnails].reverse()) {
		const value = obj(item).url;
		if (typeof value === "string" && value) return value;
	}
	if (!isYoutube(source)) return "";
	const url = new URL(source);
	const id =
		url.hostname === "youtu.be"
			? url.pathname.slice(1)
			: (url.searchParams.get("v") ??
				url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1]);
	return id && /^[a-zA-Z0-9_-]{11}$/.test(id)
		? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
		: "";
};
export const probeSchema = z.object({
	streams: z.array(
		z.object({
			codec_type: z.string().optional(),
			color_transfer: z.string().optional(),
			width: z.number().optional(),
			height: z.number().optional(),
			side_data_list: z
				.array(z.object({ rotation: z.coerce.number().optional() }))
				.optional(),
			tags: z.object({ rotate: z.coerce.number().optional() }).optional(),
		}),
	),
	format: z.object({ duration: z.coerce.number().positive() }),
});
export const biggest = (folder: string, stem: string) => {
	const files = readdirSync(folder)
		.filter(
			(name) =>
				name.startsWith(`${stem}.`) &&
				/\.(mp4|mkv|webm|mov|m4v|ts|flv)$/i.test(name) &&
				!/\.(part|ytdl)\./i.test(name),
		)
		.map((name) => join(folder, name))
		.filter((path) => !lstatSync(path).isSymbolicLink() && statSync(path).isFile())
		.sort((a, b) => statSync(b).size - statSync(a).size);
	if (!files.length) throw new Error("The download completed without a video file");
	return files[0]!;
};
const PROGRESS_ARGS = argv(
	"--newline --progress-template download:%(progress._percent_str)s",
);
const MONO_16K = argv("-vn -ar 16000 -ac 1");
const NO_AUDIO = "This file has no audio track, so there is nothing to transcribe.";
type ProbeResult = {
	duration: number;
	hdr?: true;
	width: number;
	height: number;
};
const probeCache = new Map<string, { hasAudio: boolean; info: ProbeResult }>();

export class Media {
	private previews = new Map<string, Awaited<ReturnType<Media["metadata"]>>>();
	constructor(
		readonly tools: Tools,
		readonly runner: typeof run = run,
	) {}
	async oembed(url: string, signal: AbortSignal) {
		if (!isYoutube(url)) return null;
		try {
			const { bytes } = await remoteBytes(
				`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(validateSourceUrl(url))}`,
				200000,
				signal,
			);
			signal.throwIfAborted();
			const data = obj(JSON.parse(bytes.toString("utf8")));
			if (!data.title) return null;
			return {
				title: String(data.title).slice(0, 200),
				uploader: String(data.author_name ?? "").slice(0, 120),
				duration: 0,
				live: new URL(url).pathname.includes("/live/"),
				thumbnail: String(data.thumbnail_url ?? ""),
				url,
			};
		} catch {
			signal.throwIfAborted();
			return null;
		}
	}
	async preview(url: string, signal = AbortSignal.timeout(20000), deep = true) {
		url = validateSourceUrl(url.trim());
		signal.throwIfAborted();
		const cached = this.previews.get(url);
		if (cached) return cached;
		let data = await this.oembed(url, signal);
		signal.throwIfAborted();
		if (!data) {
			if (isYoutube(url) && !deep)
				throw new Error(
					"Could not open that video. Check the link is public and complete.",
				);
			data = await this.metadata(url, signal);
			signal.throwIfAborted();
		}
		let thumbnail = "";
		try {
			if (data.thumbnail) thumbnail = await remoteImage(data.thumbnail, signal);
		} catch {
			signal.throwIfAborted();
		}
		const result = { ...data, thumbnail };
		trimOldest(this.previews, 300);
		this.previews.set(url, result);
		return result;
	}
	async saveThumb(folder: string, signal: AbortSignal, url?: string, video?: string) {
		try {
			const output = join(folder, "thumbnail.jpg");
			if (url) {
				const data = await this.preview(url, signal);
				signal.throwIfAborted();
				if (!data.thumbnail) return false;
				await Bun.write(output, Buffer.from(data.thumbnail.split(",")[1]!, "base64"));
			} else if (video) await this.thumbnail(video, output, signal);
			else return false;
			signal.throwIfAborted();
			return true;
		} catch {
			signal.throwIfAborted();
			return false;
		}
	}
	/** Run yt-dlp against a source, retrying through YouTube routes when it is refused. */
	private ytdlp(url: string, args: string[], options: Parameters<typeof run>[1] = {}) {
		const [command, ...rest] = [
			...this.downloaderArgs(),
			...args,
			validateSourceUrl(url),
		];
		return youtubeRoutes.run(
			url,
			(extra) => this.runner([command!, ...extra, ...rest], options),
			options.signal,
		);
	}
	private ffmpeg(args: string[], options: Parameters<typeof run>[1] = {}) {
		return this.runner([this.tools.path("ffmpeg"), ...args], options);
	}
	private onProgressLine(onProgress: (percent: number) => void) {
		return (line: string) => {
			const match = line.match(/download:\s*([\d.]+)%/);
			if (match) onProgress(Number(match[1]));
		};
	}
	private async dumpJson(url: string, signal?: AbortSignal, outputLimit?: number) {
		const { stdout } = await this.ytdlp(url, argv("--skip-download --dump-single-json"), {
			signal,
			timeout: 120000,
			outputLimit,
		});
		return JSON.parse(stdout) as unknown;
	}
	async downloadAudio(
		url: string,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void = () => {},
	) {
		const output = join(folder, "audio-source.m4a");
		await this.ytdlp(
			url,
			[
				...argv("-f bestaudio/best -x --audio-format m4a"),
				...PROGRESS_ARGS,
				"-o",
				output,
			],
			{ signal, onLine: this.onProgressLine(onProgress) },
		);
		return output;
	}
	async downloadSection(
		url: string,
		folder: string,
		stem: string,
		start: number,
		end: number,
		signal: AbortSignal,
		height = 720,
		exact = false,
	) {
		if (
			!/^[a-zA-Z0-9._-]+$/.test(stem) ||
			!Number.isFinite(start) ||
			!Number.isFinite(end) ||
			start < 0 ||
			end <= start
		)
			throw new Error("Invalid video section");
		mkdirSync(folder, { recursive: true });
		await this.ytdlp(
			url,
			[
				...argv(`-f bv*[height<=${height}]+ba/b[height<=${height}]`),
				...argv(`--merge-output-format mp4 --download-sections *${start}-${end}`),
				...(exact ? ["--force-keyframes-at-cuts"] : []),
				"-o",
				join(folder, `${stem}.mp4`),
			],
			{ signal, timeout: 900000 },
		);
		return biggest(folder, stem);
	}
	async audioDuration(path: string, signal: AbortSignal) {
		const { stdout } = await this.runner(
			[
				this.tools.path("ffprobe"),
				...argv("-v error -show_entries format=duration -of default=nw=1:nk=1"),
				path,
			],
			{ signal },
		);
		signal.throwIfAborted();
		const duration = Number(stdout.trim());
		if (!Number.isFinite(duration) || duration <= 0)
			throw new Error("Audio duration unavailable");
		return duration;
	}
	async probe(path: string, signal?: AbortSignal, requireAudio = true) {
		let cacheKey = "";
		try {
			const stat = this.runner === run && statSync(path);
			if (stat) cacheKey = `${path}:${stat.size}:${stat.mtimeMs}`;
		} catch {}
		const hit = probeCache.get(cacheKey);
		if (hit) {
			if (requireAudio && !hit.hasAudio) throw new Error(NO_AUDIO);
			return hit.info;
		}
		const { stdout } = await this.runner(
			[
				this.tools.path("ffprobe"),
				...argv("-v error -show_format -show_streams -of json"),
				path,
			],
			{ signal, timeout: 60000 },
		);
		const result = probeSchema.parse(JSON.parse(stdout));
		const video = result.streams.find((stream) => stream.codec_type === "video");
		if (!video?.width || !video.height)
			throw new Error("This file has no playable video stream");
		const hasAudio = result.streams.some((stream) => stream.codec_type === "audio");
		if (requireAudio && !hasAudio) throw new Error(NO_AUDIO);
		if (video.width < 16 || video.height < 16 || video.width * video.height > 3840 * 2160)
			throw new Error("This video's resolution isn't supported (4K is the largest).");
		const rotation =
			video.side_data_list?.find((data) => data.rotation !== undefined)?.rotation ??
			video.tags?.rotate ??
			0;
		const rotated = Math.abs(rotation % 180) === 90;
		const info: ProbeResult = {
			duration: result.format.duration,
			...(["smpte2084", "arib-std-b67"].includes(video.color_transfer ?? "")
				? { hdr: true }
				: {}),
			width: rotated ? video.height : video.width,
			height: rotated ? video.width : video.height,
		};
		if (cacheKey) {
			trimOldest(probeCache, 127);
			probeCache.set(cacheKey, { hasAudio, info });
		}
		return info;
	}
	downloaderArgs(): string[] {
		return [
			this.tools.path("yt-dlp"),
			...argv("--ignore-config --no-playlist --js-runtimes"),
			`deno:${this.tools.path("deno")}`,
			"--ffmpeg-location",
			this.tools.path("ffmpeg"),
			...argv("--socket-timeout 20 --retries 3"),
		];
	}
	async metadata(url: string, signal?: AbortSignal) {
		const data = obj(await this.dumpJson(url, signal));
		if (
			["playlist", "multi_video"].includes(String(data._type)) ||
			!String(data.title ?? "").trim()
		)
			throw new Error("That link is a channel or playlist, not a single video.");
		return {
			title: String(data.title ?? "Imported video").slice(0, 200),
			uploader: String(data.uploader ?? "").slice(0, 200),
			duration: Number(data.duration ?? 0),
			live: Boolean(
				data.is_live || data.is_upcoming || data.live_status === "is_upcoming",
			),
			url: String(data.url ?? ""),
			thumbnail: metadataThumbnail(data, url),
		};
	}
	async youtubeWords(
		url: string,
		signal: AbortSignal,
		english = false,
	): Promise<{ words: Word[]; language: string } | null> {
		if (!isYoutube(url)) return null;
		const metadata = await this.dumpJson(url, signal, 16000000);
		const spoken = english ? null : selectSpokenTrack(metadata);
		const track = english ? selectEnglishTrack(metadata) : spoken?.url;
		if (!track) return null;
		const response = await fetch(captionURL(track), {
			signal: withTimeout(120000, signal),
			redirect: "error",
		});
		const words = captionWords(await boundedJSON(response));
		return words.length ? { words, language: english ? "en" : spoken!.language } : null;
	}

	async download(
		url: string,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void,
	): Promise<string> {
		if (new URL(validateSourceUrl(url)).hostname.endsWith("twitch.tv")) {
			const { stdout } = await this.ytdlp(url, argv("-f b[height<=1080] --get-url"), {
				signal,
				timeout: 120000,
			});
			const playlist = stdout.trim();
			if (isTwitch(playlist)) return this.downloadPlaylist(playlist, folder, signal);
		}
		await this.ytdlp(
			url,
			[
				...PROGRESS_ARGS,
				...argv("--merge-output-format mp4 -f"),
				"bv*[height<=1080][vcodec^=avc1]+ba/b[height<=1080][vcodec^=avc1]/bv*[height<=1080]+ba/b[height<=1080]",
				"-o",
				join(folder, "source.%(ext)s"),
			],
			{
				signal,
				log: join(folder, "download.log"),
				onLine: this.onProgressLine(onProgress),
			},
		);
		return biggest(folder, "source");
	}
	async downloadPlaylist(
		url: string,
		folder: string,
		signal: AbortSignal,
	): Promise<string> {
		const relay = startAdRelay(url, signal);
		const output = join(folder, "source.mp4");
		try {
			await this.ffmpeg(
				[...argv("-hide_banner -y -i"), relay.url, ...argv("-c copy"), output],
				{ signal, log: join(folder, "download.log") },
			);
			return output;
		} finally {
			relay.stop();
		}
	}
	async audio(
		source: string,
		destination: string,
		signal: AbortSignal,
		start?: number,
		duration?: number,
	): Promise<void> {
		await this.ffmpeg(
			[
				...argv("-hide_banner -y"),
				...(start !== undefined ? ["-ss", String(start)] : []),
				"-i",
				source,
				...(duration !== undefined ? ["-t", String(duration)] : []),
				...MONO_16K,
				...argv("-c:a pcm_s16le"),
				destination,
			],
			{ signal },
		);
	}
	async clipSound(
		source: string,
		folder: string,
		start: number,
		end: number,
		signal: AbortSignal,
	) {
		if (end - start < 3 || end - start > 240)
			throw new Error("Audio listening requires a 3–240 second stretch");
		const wav = join(folder, "listen.wav"),
			ogg = join(folder, "listen.ogg");
		await this.audio(source, wav, signal, start, end - start);
		const pcm = readPCM16(await Bun.file(wav).arrayBuffer());
		let file = wav,
			mime = "audio/wav";
		try {
			await this.ffmpeg(
				[
					...argv("-v error -y -i"),
					wav,
					...argv("-c:a libopus -b:a 24k -application voip"),
					ogg,
				],
				{ signal },
			);
			file = ogg;
			mime = "audio/ogg";
		} catch (error) {
			rethrowAbort(error, signal);
		}
		const bytes = await Bun.file(file).arrayBuffer();
		return { audio: { data: Buffer.from(bytes).toString("base64"), mime }, pcm, wav };
	}

	private async readPCM(
		source: string,
		signal: AbortSignal,
		collector: { push(bytes: Uint8Array): void },
		start: number,
		length?: number,
	): Promise<void> {
		await this.ffmpeg(
			[
				...argv("-v error"),
				...(start ? ["-ss", String(start)] : []),
				"-i",
				source,
				...(length !== undefined ? ["-t", String(length)] : []),
				...MONO_16K,
				...argv("-af aresample=async=1:first_pts=0 -c:a pcm_s16le -f s16le pipe:1"),
			],
			{ signal, onStdoutBytes: (bytes) => collector.push(bytes) },
		);
	}
	async speechFrames(source: string, signal: AbortSignal, start = 0, length?: number) {
		const frames = new SpeechFrames();
		await this.readPCM(source, signal, frames, start, length);
		return frames.result();
	}
	async loudness(
		source: string,
		signal: AbortSignal,
		start = 0,
		length?: number,
	): Promise<number[]> {
		const levels = new PCMLevels();
		await this.readPCM(source, signal, levels, start, length);
		return levels.result();
	}

	async thumbnail(
		source: string,
		destination: string,
		signal: AbortSignal,
	): Promise<void> {
		const info = await this.probe(source, signal);
		signal.throwIfAborted();
		await this.ffmpeg(
			[
				...argv(`-y -ss ${Math.min(3, info.duration / 3)} -i`),
				source,
				...argv("-frames:v 1 -vf scale=480:-2 -q:v 4"),
				destination,
			],
			{ signal, timeout: 60000 },
		);
	}
}

export type MotionPair = [number, number];
export type TimeRange = [number, number];

export const bucketMotion = (pairs: MotionPair[], bucket = 2): MotionPair[] => {
	const values = pairs.length > 1 ? pairs.slice(1) : pairs;
	const buckets = new Map<number, number[]>();
	for (const [time, value] of values) {
		const idx = Math.trunc(time / bucket);
		const group = buckets.get(idx) ?? [];
		group.push(value);
		buckets.set(idx, group);
	}
	return [...buckets]
		.sort(([a], [b]) => a - b)
		.map(([idx, group]) => [
			idx * bucket,
			group.reduce((sum, v) => sum + v, 0) / group.length,
		]);
};

export const staticRanges = (
	pairs: MotionPair[],
	bucket = 2,
	threshold = 0.4,
	minSeconds = 6,
): TimeRange[] => {
	const ranges: TimeRange[] = [];
	let start: number | null = null;
	for (const [time, value] of pairs) {
		if (value < threshold) start ??= time;
		else if (start !== null) {
			ranges.push([start, time]);
			start = null;
		}
	}
	if (start !== null) ranges.push([start, pairs.at(-1)![0] + bucket]);
	return ranges.filter(([a, b]) => b - a >= minSeconds);
};

export const staticOverlap = (start: number, end: number, ranges: TimeRange[]): number =>
	ranges.reduce(
		(sum, [a, b]) => sum + Math.max(0, Math.min(b, end) - Math.max(a, start)),
		0,
	);

export const rejectStatic = (start: number, end: number, ranges: TimeRange[]): boolean =>
	staticOverlap(start, end, ranges) > 0.5 * Math.max(1, end - start);

export const motionMap = async (
	tools: Tools,
	path: string,
	signal?: AbortSignal,
	bucket = 2,
): Promise<MotionPair[]> => {
	const pairs: MotionPair[] = [];
	let time = 0;
	try {
		await run(
			[
				tools.path("ffmpeg"),
				...argv("-hide_banner -loglevel error -i"),
				path,
				"-vf",
				"tblend=all_mode=difference,scale=160:-2:flags=area,signalstats,metadata=print:file=-",
				...argv("-an -f null -"),
			],
			{
				signal,
				timeout: 900000,
				onLine: (line) => {
					const pts = line.match(/pts_time:([0-9.]+)/);
					if (pts) {
						time = Number(pts[1]);
						return;
					}
					const value = line.match(/lavfi\.signalstats\.YAVG=([0-9.]+)/);
					if (value) pairs.push([time, Number(value[1])]);
				},
			},
		);
	} catch {
		signal?.throwIfAborted();
		return [];
	}
	return bucketMotion(pairs, bucket);
};
