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
		const angle = ((inverse ? 2 : -2) * Math.PI) / width,
			stepR = Math.cos(angle),
			stepI = Math.sin(angle);
		for (let start = 0; start < size; start += width) {
			let r = 1,
				im = 0;
			for (let offset = 0; offset < width / 2; offset++) {
				const a = start + offset,
					b = a + width / 2;
				const br = real[b]! * r - imag[b]! * im,
					bi = real[b]! * im + imag[b]! * r;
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
/** Raw PCM correlation, retaining reference's unnormalized maximum and first tie. */
export const findOffset = (
	full: Int16Array,
	part: Int16Array,
	expected: number,
	search = 20,
): number => {
	const n = Math.min(part.length, 30 * 16000),
		start = Math.max(0, Math.trunc((expected - search) * 16000));
	const hay = full.subarray(start, Math.trunc((expected + search) * 16000) + n);
	let magnitude = 0;
	for (let i = 0; i < n; i++) magnitude += Math.abs(part[i]!);
	if (n < 16000 || hay.length < n || magnitude / Math.max(1, n) < 20) return expected;
	let size = 1;
	while (size <= hay.length + n) size *= 2;
	const ar = new Float64Array(size),
		ai = new Float64Array(size),
		br = new Float64Array(size),
		bi = new Float64Array(size);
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
