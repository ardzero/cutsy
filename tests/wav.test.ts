import { test, expect } from "bun:test";
import { readPCM16 } from "../src/bun/backend/brain/wav";
function fixture() {
	const buffer = new ArrayBuffer(48),
		view = new DataView(buffer);
	const tag = (at: number, text: string) =>
		[...text].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
	tag(0, "RIFF");
	view.setUint32(4, 40, true);
	tag(8, "WAVE");
	tag(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, 16000, true);
	view.setUint32(28, 32000, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	tag(36, "data");
	view.setUint32(40, 4, true);
	view.setInt16(44, -123, true);
	view.setInt16(46, 456, true);
	return { buffer, view };
}
test("decoded WAV samples are read as mono signed little-endian PCM", () => {
	expect([...readPCM16(fixture().buffer)]).toEqual([-123, 456]);
});
test("truncated and incompatible decoded WAV files are rejected", () => {
	const { buffer, view } = fixture();
	view.setUint32(40, 500, true);
	expect(() => readPCM16(buffer)).toThrow("truncated");
	view.setUint32(40, 4, true);
	view.setUint32(24, 44100, true);
	expect(() => readPCM16(buffer)).toThrow("16 kHz");
	expect(() => readPCM16(new ArrayBuffer(4))).toThrow("WAV");
});
