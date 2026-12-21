import { roundEven } from "../../shared/templates";
import type { Picture } from "../../shared/profiles";
import type { Tools } from "./tools";
import { run } from "./process";
import { argv } from "./util";
export const artworkType = (bytes: Uint8Array): string => {
	const b = Buffer.from(bytes);
	if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
		return "image/png";
	if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
	if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP")
		return "image/webp";
	if (["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString())) return "image/gif";
	if (b.subarray(4, 8).toString() === "ftyp") return "video/mp4";
	if (b.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]))) return "video/webm";
	if (["wide", "moov", "mdat"].includes(b.subarray(4, 8).toString()))
		return "video/quicktime";
	return "";
};
type Seconds = string | number;

export class Artwork {
	private webp = true;
	constructor(
		readonly tools: Tools,
		readonly execute = run,
	) {}
	private async probe(bytes: Uint8Array, args: string, outputLimit: number) {
		const { stdout } = await this.execute(
			[
				this.tools.path("ffprobe"),
				...argv(`-v error -protocol_whitelist pipe ${args} -of json pipe:0`),
			],
			{ input: bytes, timeout: 15_000, outputLimit },
		);
		return JSON.parse(stdout) as {
			streams?: {
				codec_type?: string;
				width?: number;
				height?: number;
				duration?: Seconds;
			}[];
			format?: { duration?: Seconds };
			frames?: { duration_time?: Seconds; pkt_duration_time?: Seconds }[];
		};
	}
	async inspect(bytes: Uint8Array) {
		const type = artworkType(bytes);
		if (!type) throw Error("Invalid artwork content");
		const info = await this.probe(
			bytes,
			"-show_entries stream=codec_type,width,height,duration:format=duration",
			20000,
		);
		const video = info.streams?.find((s) => s.codec_type === "video");
		const width = Number(video?.width);
		const height = Number(video?.height);
		let duration = Number(info.format?.duration || video?.duration) || 0;
		if (
			!Number.isInteger(width) ||
			!Number.isInteger(height) ||
			width <= 0 ||
			height <= 0 ||
			width > 16384 ||
			height > 16384 ||
			width * height > 40_000_000
		)
			throw Error("Invalid artwork dimensions");
		if (
			type === "image/gif" ||
			(type === "image/webp" && Buffer.from(bytes).includes(Buffer.from("ANIM")))
		) {
			const { frames } = await this.probe(
				bytes,
				"-show_frames -show_entries frame=pkt_duration_time,duration_time",
				2_000_000,
			);
			if (!Array.isArray(frames) || !frames.length) throw Error("Unreadable animation");
			duration = frames.reduce(
				(total, frame) =>
					total + (Number(frame.duration_time || frame.pkt_duration_time) || 0),
				0,
			);
			if (!duration) throw Error("Animation duration unavailable");
		}
		if (type.startsWith("video/") && !duration) throw Error("Video duration unavailable");

		if (duration > 60)
			throw Error("Logo videos and animations must be at most 60 seconds");
		return { type, width, height, duration };
	}
	async shrink(picture: Picture, width: number): Promise<Picture> {
		const input = Buffer.from(picture.data, "base64");
		if (input.length > 4_000_000) throw Error("Image too large");
		const info = await this.inspect(input);
		if (!info.type.startsWith("image/")) throw Error("Expected a picture");
		const encode = async (webp: boolean): Promise<Picture> => {
			const controller = new AbortController(),
				chunks: Uint8Array[] = [];
			let size = 0;
			await this.execute(
				[
					this.tools.path("ffmpeg"),
					...argv("-v error -protocol_whitelist pipe -i pipe:0 -frames:v 1 -vf"),
					`scale=${Math.min(info.width, width)}:${Math.max(1, roundEven((info.height * Math.min(info.width, width)) / info.width))}:flags=lanczos`,
					"-c:v",
					...argv(webp ? "libwebp -quality 80 -compression_level 4" : "png"),
					...argv("-f image2pipe pipe:1"),
				],
				{
					input,
					timeout: 15_000,
					signal: controller.signal,
					onStdoutBytes: (chunk) => {
						size += chunk.length;
						if (size > 600000) {
							controller.abort();
							return;
						}
						chunks.push(chunk);
					},
				},
			);
			const bytes = Buffer.concat(chunks),
				type = artworkType(bytes);
			if (type !== (webp ? "image/webp" : "image/png"))
				throw Error("Image conversion failed");
			return { type, data: bytes.toString("base64") };
		};
		if (this.webp)
			try {
				return await encode(true);
			} catch (error) {
				if (!/Unknown encoder.*libwebp/i.test(String(error))) throw error;
				this.webp = false;
			}
		return encode(false);
	}
}
