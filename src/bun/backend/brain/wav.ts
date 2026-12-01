export function readPCM16(buffer: ArrayBuffer): Int16Array {
	const data = new DataView(buffer);
	const tag = (offset: number) =>
		String.fromCharCode(...new Uint8Array(buffer, offset, 4));
	if (buffer.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE")
		throw new Error("The decoded audio is not a WAV file");
	let format = false;
	for (let offset = 12; offset + 8 <= buffer.byteLength;) {
		const size = data.getUint32(offset + 4, true),
			start = offset + 8;
		if (start + size > buffer.byteLength)
			throw new Error("The decoded audio is truncated");
		if (tag(offset) === "fmt ") {
			if (
				size < 16 ||
				data.getUint16(start, true) !== 1 ||
				data.getUint16(start + 2, true) !== 1 ||
				data.getUint32(start + 4, true) !== 16000 ||
				data.getUint16(start + 14, true) !== 16
			)
				throw new Error("Expected mono 16 kHz PCM audio");
			format = true;
		}
		if (tag(offset) === "data") {
			if (!format || size % 2)
				throw new Error("The decoded audio has an invalid sample layout");
			return Int16Array.from({ length: size / 2 }, (_, i) =>
				data.getInt16(start + i * 2, true),
			);
		}
		offset = start + size + (size % 2);
	}
	throw new Error("The decoded audio has no samples");
}
