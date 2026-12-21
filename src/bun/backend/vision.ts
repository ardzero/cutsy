import { run } from "./process";
import type { Tools } from "./tools";

export type DetectedFace = [number, number, number, number];

const parseFaceLine = (line: string, threshold: number): DetectedFace[] => {
	const faces = JSON.parse(line) as [number, number, number, number, number][];
	return faces.filter((f) => f[4] >= threshold).map(([x, y, w, h]) => [x, y, w, h]);
};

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
	return parseFaceLine(stdout, threshold);
};

/* Run face detection on multiple frames in a single process invocation. */
export const detectFacesBatch = async (
	tools: Tools,
	frames: Uint8Array[],
	width: number,
	height: number,
	signal?: AbortSignal,
	threshold = 75,
): Promise<DetectedFace[][]> => {
	if (!frames.length) return [];
	const { stdout } = await run(
		[tools.path("face-detector"), String(width), String(height)],
		{
			input: Buffer.concat(frames),
			signal,
			timeout: Math.max(30000, frames.length * 5000),
		},
	);
	const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
	return frames.map((_, i) => (lines[i] ? parseFaceLine(lines[i]!, threshold) : []));
};

/* Keep one face-detector process alive across streaming frames (avoids per-frame spawns). */
export const openFaceDetector = (
	tools: Tools,
	width: number,
	height: number,
	signal?: AbortSignal,
) => {
	signal?.throwIfAborted();
	const proc = Bun.spawn([tools.path("face-detector"), String(width), String(height)], {
		stdin: "pipe",
		stdout: "pipe",
		stderr: "ignore",
		windowsHide: true,
	});
	const handleAbort = () => proc.kill();
	signal?.addEventListener("abort", handleAbort, { once: true });
	const reader = proc.stdout.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	const readLine = async (): Promise<string> => {
		for (;;) {
			const nl = buffer.indexOf("\n");
			if (nl >= 0) {
				const line = buffer.slice(0, nl).trim();
				buffer = buffer.slice(nl + 1);
				return line;
			}
			const { value, done } = await reader.read();
			if (done) throw new Error("Face detector exited unexpectedly");
			buffer += decoder.decode(value, { stream: true });
		}
	};
	return {
		detect: async (bgr: Uint8Array, threshold = 75): Promise<DetectedFace[]> => {
			signal?.throwIfAborted();
			proc.stdin.write(bgr);
			await proc.stdin.flush();
			return parseFaceLine(await readLine(), threshold);
		},
		close: async () => {
			signal?.removeEventListener("abort", handleAbort);
			try {
				await proc.stdin.end();
			} catch {}
			try {
				await reader.cancel();
			} catch {}
			if (proc.exitCode === null) proc.kill();
			await proc.exited;
		},
	};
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
	const proc = Bun.spawn(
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
		{ stdout: "pipe", stderr: "ignore", windowsHide: true },
	);
	const handleAbort = () => proc.kill();
	signal.addEventListener("abort", handleAbort, { once: true });
	const size = width * height * 3;
	let frame = new Uint8Array(size);
	let used = 0;
	try {
		for await (const bytes of proc.stdout) {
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
		if ((await proc.exited) !== 0) throw new Error("Video frame analysis failed");
	} finally {
		signal.removeEventListener("abort", handleAbort);
		if (proc.exitCode === null) proc.kill();
		await proc.exited;
	}
};

/** BT.601 BGR24 to 8-bit grayscale without WASM overhead. */
export const grayFrame = (bgr: Uint8Array, width: number, height: number): Uint8Array => {
	const count = width * height;
	const out = new Uint8Array(count);
	for (let i = 0, j = 0; i < count; i++, j += 3) {
		out[i] = (29 * bgr[j]! + 150 * bgr[j + 1]! + 77 * bgr[j + 2]! + 128) >> 8;
	}
	return out;
};

/** Fast area (downsample) or bilinear resize of an 8-bit grayscale buffer. */
export const resizeGray = (
	gray: Uint8Array,
	width: number,
	height: number,
	outputWidth: number,
	outputHeight: number,
	box = { x: 0, y: 0, w: width, h: height },
	area = true,
): number[] => {
	const x0 = Math.max(0, Math.trunc(box.x));
	const y0 = Math.max(0, Math.trunc(box.y));
	const w = Math.min(width - x0, Math.trunc(box.w));
	const h = Math.min(height - y0, Math.trunc(box.h));
	const out = Array.from({ length: outputWidth * outputHeight }, () => 0);
	if (w <= 0 || h <= 0) return out;
	const scaleX = w / outputWidth;
	const scaleY = h / outputHeight;
	if (area && scaleX >= 1 && scaleY >= 1) {
		for (let dy = 0; dy < outputHeight; dy++) {
			const sy0 = Math.floor(dy * scaleY);
			const sy1 = Math.min(h, Math.max(sy0 + 1, Math.ceil((dy + 1) * scaleY)));
			for (let dx = 0; dx < outputWidth; dx++) {
				const sx0 = Math.floor(dx * scaleX);
				const sx1 = Math.min(w, Math.max(sx0 + 1, Math.ceil((dx + 1) * scaleX)));
				let sum = 0;
				let count = 0;
				for (let sy = sy0; sy < sy1; sy++) {
					const row = (y0 + sy) * width + x0;
					for (let sx = sx0; sx < sx1; sx++) {
						sum += gray[row + sx]!;
						count++;
					}
				}
				out[dy * outputWidth + dx] = Math.round(sum / count);
			}
		}
		return out;
	}
	for (let dy = 0; dy < outputHeight; dy++) {
		const fy = Math.max(0, Math.min(h - 1, (dy + 0.5) * scaleY - 0.5));
		const iy0 = Math.floor(fy);
		const iy1 = Math.min(h - 1, iy0 + 1);
		const wy = fy - iy0;
		const row0 = (y0 + iy0) * width + x0;
		const row1 = (y0 + iy1) * width + x0;
		for (let dx = 0; dx < outputWidth; dx++) {
			const fx = Math.max(0, Math.min(w - 1, (dx + 0.5) * scaleX - 0.5));
			const ix0 = Math.floor(fx);
			const ix1 = Math.min(w - 1, ix0 + 1);
			const wx = fx - ix0;
			const top = gray[row0 + ix0]! * (1 - wx) + gray[row0 + ix1]! * wx;
			const bot = gray[row1 + ix0]! * (1 - wx) + gray[row1 + ix1]! * wx;
			out[dy * outputWidth + dx] = Math.round(top * (1 - wy) + bot * wy);
		}
	}
	return out;
};

/** Fraction of frames with a strong Sobel edge at each pixel (replaces WASM Canny). */
export const persistentEdges = (
	frames: Uint8Array[],
	width: number,
	height: number,
): Float64Array => {
	const out = new Float64Array(width * height);
	if (!frames.length) return out;
	for (const frame of frames) {
		const g = frame.length === width * height ? frame : grayFrame(frame, width, height);
		for (let y = 1; y < height - 1; y++) {
			const prev = (y - 1) * width;
			const curr = y * width;
			const next = (y + 1) * width;
			for (let x = 1; x < width - 1; x++) {
				const gx =
					-g[prev + x - 1]! +
					g[prev + x + 1]! -
					2 * g[curr + x - 1]! +
					2 * g[curr + x + 1]! -
					g[next + x - 1]! +
					g[next + x + 1]!;
				const gy =
					-g[prev + x - 1]! -
					2 * g[prev + x]! -
					g[prev + x + 1]! +
					g[next + x - 1]! +
					2 * g[next + x]! +
					g[next + x + 1]!;
				if (Math.abs(gx) + Math.abs(gy) >= 120) out[curr + x]!++;
			}
		}
	}
	for (let i = 0; i < out.length; i++) out[i]! /= frames.length;
	return out;
};

export const snapCameraLines = (
	box: [number, number, number, number],
	frames: Uint8Array[],
): [number, number, number, number] => {
	if (frames.length < 2) return box;
	const E = persistentEdges(frames, 1280, 720);
	const [l, t, r, b] = box;
	const best = (c0: number, a: number, b2: number, vertical: boolean) => {
		const extent = vertical ? 1280 : 720;
		const lo = Math.trunc(Math.max(0, c0 - extent * 0.03));
		const hi = Math.trunc(Math.min(extent - 1, c0 + extent * 0.03));
		if (b2 <= a) return c0;
		let value = c0;
		let distance = Infinity;
		for (let line = lo; line <= hi; line++) {
			let total = 0;
			let count = 0;
			for (let j = Math.trunc(a); j < Math.trunc(b2); j++) {
				if (j < 0 || j >= (vertical ? 720 : 1280)) continue;
				total += E[vertical ? j * 1280 + line : line * 1280 + j]!;
				count++;
			}
			if (count && total / count > 0.45 && Math.abs(line - c0) < distance) {
				value = line;
				distance = Math.abs(line - c0);
			}
		}
		return value;
	};
	let l2 = best(l, t, b, true);
	let r2 = best(r, t, b, true);
	let t2 = best(t, l2, r2, false);
	let b2 = best(b, l2, r2, false);
	if (l2 < 1280 * 0.015) l2 = 0;
	if (t2 < 720 * 0.015) t2 = 0;
	if (r2 > 1280 * 0.985) r2 = 1280;
	if (b2 > 720 * 0.985) b2 = 720;
	return r2 - l2 > 1280 * 0.05 && b2 - t2 > 720 * 0.05 ? [l2, t2, r2, b2] : box;
};
