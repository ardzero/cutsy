import { youtubeRoutes } from "./media/routes";
import { z } from "zod";
import { join } from "node:path";
import { run } from "./process";
import { isTwitch, startAdRelay } from "./adskip";
import { readPCM16 } from "./brain/wav";
import { SpeechFrames } from "./speech/chunks";
import { PCMLevels } from "./brain/levels";
import { obj } from "./ai";
import {
	isYoutube,
	selectSpokenTrack,
	selectEnglishTrack,
	captionWords,
	captionURL,
	boundedJSON,
} from "./media/captions";
import type { Word } from "../../shared/model";
import type { Tools } from "./tools";

export function validateSourceUrl(value: string): string {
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
}
export const probeSchema = z.object({
	streams: z.array(
		z.object({
			codec_type: z.string().optional(),
			width: z.number().optional(),
			height: z.number().optional(),
		}),
	),
	format: z.object({ duration: z.coerce.number().positive() }),
});
export class Media {
	constructor(readonly tools: Tools) {}
	private downloadRun(
		url: string,
		command: string[],
		options: Parameters<typeof run>[1] = {},
	) {
		return youtubeRoutes.run(
			url,
			(extra) => run([command[0]!, ...extra, ...command.slice(1)], options),
			options.signal,
		);
	}
	async downloadAudio(
		url: string,
		folder: string,
		signal: AbortSignal,
		onProgress: (percent: number) => void = () => {},
	) {
		const output = join(folder, "audio-source.m4a");
		await this.downloadRun(
			url,
			[
				...this.downloaderArgs(),
				"-f",
				"bestaudio/best",
				"-x",
				"--audio-format",
				"m4a",
				"--newline",
				"--progress-template",
				"download:%(progress._percent_str)s",
				"-o",
				output,
				validateSourceUrl(url),
			],
			{
				signal,
				onLine: (line) => {
					const match = line.match(/download:\s*([\d.]+)%/);
					if (match) onProgress(Number(match[1]));
				},
			},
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
		const output = join(folder, `${stem}.mp4`);
		const { mkdirSync } = await import("node:fs");
		mkdirSync(folder, { recursive: true });
		await this.downloadRun(
			url,
			[
				...this.downloaderArgs(),
				"-f",
				`bv*[height<=${height}]+ba/b[height<=${height}]`,
				"--merge-output-format",
				"mp4",
				"--download-sections",
				`*${start}-${end}`,
				...(exact ? ["--force-keyframes-at-cuts"] : []),
				"-o",
				output,
				validateSourceUrl(url),
			],
			{ signal, timeout: 900000 },
		);
		return output;
	}
	async audioDuration(path: string, signal: AbortSignal) {
		const { stdout } = await run(
			[
				this.tools.path("ffprobe"),
				"-v",
				"error",
				"-show_entries",
				"format=duration",
				"-of",
				"default=nw=1:nk=1",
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
	async probe(path: string, signal?: AbortSignal) {
		const { stdout } = await run(
			[
				this.tools.path("ffprobe"),
				"-v",
				"error",
				"-show_format",
				"-show_streams",
				"-of",
				"json",
				path,
			],
			{ signal, timeout: 60000 },
		);
		const result = probeSchema.parse(JSON.parse(stdout));
		const video = result.streams.find((stream) => stream.codec_type === "video");
		if (!video?.width || !video.height)
			throw new Error("This file has no playable video stream");
		return { duration: result.format.duration, width: video.width, height: video.height };
	}
	downloaderArgs(): string[] {
		return [
			this.tools.path("yt-dlp"),
			"--ignore-config",
			"--no-playlist",
			"--js-runtimes",
			`deno:${this.tools.path("deno")}`,
			"--ffmpeg-location",
			this.tools.path("ffmpeg"),
			"--socket-timeout",
			"20",
			"--retries",
			"3",
		];
	}
	async metadata(url: string, signal?: AbortSignal) {
		const { stdout } = await this.downloadRun(
			url,
			[
				...this.downloaderArgs(),
				"--skip-download",
				"--dump-single-json",
				validateSourceUrl(url),
			],
			{ signal, timeout: 120000 },
		);
		const data = obj(JSON.parse(stdout));
		return {
			title: String(data.title ?? "Imported video").slice(0, 200),
			uploader: String(data.uploader ?? "").slice(0, 200),
			duration: Number(data.duration ?? 0),
			live: Boolean(
				data.is_live || data.is_upcoming || data.live_status === "is_upcoming",
			),
			url: String(data.url ?? ""),
			thumbnail: String(data.thumbnail ?? ""),
		};
	}
	async youtubeWords(
		url: string,
		signal: AbortSignal,
		english = false,
	): Promise<{ words: Word[]; language: string } | null> {
		if (!isYoutube(url)) return null;
		const { stdout } = await this.downloadRun(
			url,
			[
				...this.downloaderArgs(),
				"--skip-download",
				"--dump-single-json",
				validateSourceUrl(url),
			],
			{ signal, timeout: 120000, outputLimit: 16000000 },
		);
		const metadata: unknown = JSON.parse(stdout);
		const spoken = english ? null : selectSpokenTrack(metadata);
		const track = english ? selectEnglishTrack(metadata) : spoken?.url;
		if (!track) return null;
		const response = await fetch(captionURL(track), {
			signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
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
			const { stdout } = await this.downloadRun(
				url,
				[
					...this.downloaderArgs(),
					"-f",
					"b[height<=1080]",
					"--get-url",
					validateSourceUrl(url),
				],
				{ signal, timeout: 120000 },
			);
			const playlist = stdout.trim();
			if (isTwitch(playlist)) return this.downloadPlaylist(playlist, folder, signal);
		}
		await this.downloadRun(
			url,
			[
				...this.downloaderArgs(),
				"--newline",
				"--progress-template",
				"download:%(progress._percent_str)s",
				"--merge-output-format",
				"mp4",
				"-f",
				"bv*[height<=1080]+ba/b[height<=1080]",
				"-o",
				join(folder, "source.%(ext)s"),
				validateSourceUrl(url),
			],
			{
				signal,
				log: join(folder, "download.log"),
				onLine(line) {
					const match = line.match(/download:\s*([\d.]+)%/);
					if (match) onProgress(Number(match[1]));
				},
			},
		);
		const { readdirSync } = await import("node:fs");
		const file = readdirSync(folder).find((file) =>
			/^source\.(mp4|mkv|webm|mov)$/.test(file),
		);
		if (!file) throw new Error("The download completed without a video file");
		return join(folder, file);
	}
	async downloadPlaylist(
		url: string,
		folder: string,
		signal: AbortSignal,
	): Promise<string> {
		const relay = startAdRelay(url, signal);
		const output = join(folder, "source.mp4");
		try {
			await run(
				[
					this.tools.path("ffmpeg"),
					"-hide_banner",
					"-y",
					"-i",
					relay.url,
					"-c",
					"copy",
					output,
				],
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
		await run(
			[
				this.tools.path("ffmpeg"),
				"-hide_banner",
				"-y",
				...(start !== undefined ? ["-ss", String(start)] : []),
				"-i",
				source,
				...(duration !== undefined ? ["-t", String(duration)] : []),
				"-vn",
				"-ar",
				"16000",
				"-ac",
				"1",
				"-c:a",
				"pcm_s16le",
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
			await run(
				[
					this.tools.path("ffmpeg"),
					"-v",
					"error",
					"-y",
					"-i",
					wav,
					"-c:a",
					"libopus",
					"-b:a",
					"24k",
					"-application",
					"voip",
					ogg,
				],
				{ signal },
			);
			file = ogg;
			mime = "audio/ogg";
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof Error && error.name === "AbortError") throw error;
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
		await run(
			[
				this.tools.path("ffmpeg"),
				"-v",
				"error",
				...(start ? ["-ss", String(start)] : []),
				"-i",
				source,
				...(length !== undefined ? ["-t", String(length)] : []),
				"-vn",
				"-ar",
				"16000",
				"-ac",
				"1",
				"-af",
				"aresample=async=1:first_pts=0",
				"-c:a",
				"pcm_s16le",
				"-f",
				"s16le",
				"pipe:1",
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
		await run(
			[
				this.tools.path("ffmpeg"),
				"-y",
				"-ss",
				"1",
				"-i",
				source,
				"-frames:v",
				"1",
				"-vf",
				"scale=640:-2",
				destination,
			],
			{ signal, timeout: 60000 },
		);
	}
}
