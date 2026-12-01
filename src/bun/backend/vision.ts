import cvModule from "@techstark/opencv-js";
const { cv } = await new Promise<{ cv: typeof cvModule }>((resolve) => {
	if (cvModule instanceof Promise) {
		cvModule.then((value) => resolve({ cv: value }));
		return;
	}
	if (cvModule.Mat) {
		resolve({ cv: cvModule });
		return;
	}
	cvModule.onRuntimeInitialized = () => resolve({ cv: cvModule });
});
export const grayFrame = (bgr: Uint8Array, width: number, height: number): Uint8Array => {
	const source = cv.matFromArray(height, width, cv.CV_8UC3, bgr),
		gray = new cv.Mat();
	try {
		cv.cvtColor(source, gray, cv.COLOR_BGR2GRAY);
		return new Uint8Array(gray.data);
	} finally {
		source.delete();
		gray.delete();
	}
};
export const resizeGray = (
	gray: Uint8Array,
	width: number,
	height: number,
	outputWidth: number,
	outputHeight: number,
	box = { x: 0, y: 0, w: width, h: height },
	area = true,
): number[] => {
	const source = cv.matFromArray(height, width, cv.CV_8UC1, gray),
		output = new cv.Mat();
	const x = Math.max(0, Math.trunc(box.x)),
		y = Math.max(0, Math.trunc(box.y)),
		w = Math.min(width - x, Math.trunc(box.w)),
		h = Math.min(height - y, Math.trunc(box.h));
	if (w <= 0 || h <= 0) {
		source.delete();
		output.delete();
		return Array(outputWidth * outputHeight).fill(0);
	}
	const region = source.roi(new cv.Rect(x, y, w, h));
	const part = region.clone();
	region.delete();
	try {
		cv.resize(
			part,
			output,
			new cv.Size(outputWidth, outputHeight),
			0,
			0,
			area ? cv.INTER_AREA : cv.INTER_LINEAR,
		);
		return Array.from(output.data);
	} finally {
		source.delete();
		part.delete();
		output.delete();
	}
};
export const persistentEdges = (
	frames: Uint8Array[],
	width: number,
	height: number,
): Float64Array => {
	const out = new Float64Array(width * height);
	for (const frame of frames) {
		const source = cv.matFromArray(
				height,
				width,
				cv.CV_8UC1,
				grayFrame(frame, width, height),
			),
			edges = new cv.Mat();
		try {
			cv.Canny(source, edges, 60, 160);
			for (let i = 0; i < out.length; i++) if (edges.data[i]) out[i]!++;
		} finally {
			source.delete();
			edges.delete();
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
	const E = persistentEdges(frames, 1280, 720),
		[l, t, r, b] = box;
	const best = (c0: number, a: number, b2: number, vertical: boolean) => {
		const extent = vertical ? 1280 : 720,
			lo = Math.trunc(Math.max(0, c0 - extent * 0.03)),
			hi = Math.trunc(Math.min(extent - 1, c0 + extent * 0.03));
		let value = c0,
			distance = Infinity;
		if (b2 <= a) return c0;
		for (let line = lo; line <= hi; line++) {
			let total = 0,
				count = 0;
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
	let l2 = best(l, t, b, true),
		r2 = best(r, t, b, true),
		t2 = best(t, l2, r2, false),
		b2 = best(b, l2, r2, false);
	if (l2 < 1280 * 0.015) l2 = 0;
	if (t2 < 720 * 0.015) t2 = 0;
	if (r2 > 1280 * 0.985) r2 = 1280;
	if (b2 > 720 * 0.985) b2 = 720;
	return r2 - l2 > 1280 * 0.05 && b2 - t2 > 720 * 0.05 ? [l2, t2, r2, b2] : box;
};
