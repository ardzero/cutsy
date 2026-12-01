import type { Picture } from "../../shared/profiles";
import type { Tools } from "./tools";
import { run } from "./process";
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
export class Artwork {
	constructor(
		readonly tools: Tools,
		readonly execute = run,
	) {}
	async inspect(bytes: Uint8Array) {
		const type = artworkType(bytes);
		if (!type) throw Error("Invalid artwork content");
		const { stdout } = await this.execute(
			[
				this.tools.path("ffprobe"),
				"-v",
				"error",
				"-protocol_whitelist",
				"pipe,file",
				"-show_entries",
				"stream=codec_type,width,height,duration:format=duration",
				"-of",
				"json",
				"pipe:0",
			],
			{ input: bytes, timeout: 15_000, outputLimit: 20000 },
		);
		const info = JSON.parse(stdout),
			video = info.streams?.find((s: any) => s.codec_type === "video"),
			width = Number(video?.width),
			height = Number(video?.height),
			duration = Number(info.format?.duration || video?.duration) || 0;
		if (!width || !height || width * height > 40_000_000)
			throw Error("Invalid artwork dimensions");
		if (duration > 60)
			throw Error("Logo videos and animations must be at most 60 seconds");
		return { type, width, height, duration };
	}
	async shrink(picture: Picture, width: number): Promise<Picture> {
		const input = Buffer.from(picture.data, "base64");
		if (input.length > 4_000_000) throw Error("Image too large");
		const info = await this.inspect(input);
		if (!info.type.startsWith("image/")) throw Error("Expected a picture");
		const controller = new AbortController(),
			chunks: Uint8Array[] = [];
		let size = 0;
		await this.execute(
			[
				this.tools.path("ffmpeg"),
				"-v",
				"error",
				"-protocol_whitelist",
				"pipe,file",
				"-i",
				"pipe:0",
				"-frames:v",
				"1",
				"-vf",
				`scale=${Math.min(info.width, width)}:-1:flags=lanczos`,
				"-c:v",
				"libwebp",
				"-quality",
				"80",
				"-compression_level",
				"4",
				"-f",
				"image2pipe",
				"pipe:1",
			],
			{
				input,
				timeout: 15_000,
				signal: controller.signal,
				onStdoutBytes: (chunk) => {
					size += chunk.length;
					if (size > 600_000) {
						controller.abort();
						return;
					}
					chunks.push(chunk);
				},
			},
		);
		const output = Buffer.concat(chunks);
		if (artworkType(output) !== "image/webp") throw Error("Image conversion failed");
		return { type: "image/webp", data: output.toString("base64") };
	}
}
