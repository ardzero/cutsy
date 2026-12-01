import { run } from "./process";
import type { Tools } from "./tools";
export type DetectedFace = [number, number, number, number];
export const detectFaces = async (
	tools: Tools,
	bgr: Uint8Array,
	width: number,
	height: number,
	signal?: AbortSignal,
	threshold = 75,
): Promise<DetectedFace[]> => {
	const { stdout } = await run(
		[tools.path("face-detector"), String(width), String(height)],
		{ input: bgr, signal, timeout: 30000 },
	);
	const faces = JSON.parse(stdout) as [number, number, number, number, number][];
	return faces.filter((f) => f[4] >= threshold).map(([x, y, w, h]) => [x, y, w, h]);
};
export const readFrames = async function* (
	tools: Tools,
	source: string,
	width: number,
	height: number,
	signal: AbortSignal,
	start: number,
	duration: number,
	fps: number,
	prefilter = "",
	grayscale = false,
): AsyncGenerator<Uint8Array> {
	signal.throwIfAborted();
	const process = Bun.spawn(
		[
			tools.path("ffmpeg"),
			"-v",
			"error",
			"-ss",
			start.toFixed(2),
			"-t",
			duration.toFixed(2),
			"-i",
			source,
			"-an",
			"-vf",
			`${prefilter}fps=${fps},scale=${width}:${height}${grayscale ? ",format=gray,format=bgr24" : ":flags=fast_bilinear"}`,
			"-f",
			"rawvideo",
			"-pix_fmt",
			"bgr24",
			"pipe:1",
		],
		{ stdout: "pipe", stderr: "ignore" },
	);
	const handleAbort = () => process.kill();
	signal.addEventListener("abort", handleAbort, { once: true });
	const size = width * height * 3;
	let frame = new Uint8Array(size),
		used = 0;
	try {
		for await (const bytes of process.stdout) {
			let offset = 0;
			while (offset < bytes.length) {
				const length = Math.min(size - used, bytes.length - offset);
				frame.set(bytes.subarray(offset, offset + length), used);
				used += length;
				offset += length;
				if (used === size) {
					yield frame;
					frame = new Uint8Array(size);
					used = 0;
				}
			}
		}
		signal.throwIfAborted();
		if ((await process.exited) !== 0) throw new Error("Video frame analysis failed");
	} finally {
		signal.removeEventListener("abort", handleAbort);
		if (process.exitCode === null) process.kill();
		await process.exited;
	}
};
