// Adapted from reference transcribe._chunks. Copyright (c) 2026 reference contributors. MIT.
const rate = 16000;
const hop = 800;

/** Keep 50 ms RMS frames, never the full decoded video in memory. */
export class SpeechFrames {
	private lowByte: number | undefined;
	private count = 0;
	private sum = 0;
	private samples = 0;
	private frames: number[] = [];
	push(bytes: Uint8Array) {
		for (const byte of bytes) {
			if (this.lowByte === undefined) {
				this.lowByte = byte;
				continue;
			}
			const raw = this.lowByte | (byte << 8);
			this.lowByte = undefined;
			const sample = Math.fround((raw >= 32768 ? raw - 65536 : raw) / 32768);
			this.sum += Math.fround(sample * sample);
			this.samples++;
			if (++this.count === hop) {
				this.frames.push(Math.sqrt(this.sum / hop));
				this.count = 0;
				this.sum = 0;
			}
		}
	}
	result() {
		return { frames: this.frames, samples: this.samples };
	}
}

export function quietChunks(
	frames: readonly number[],
	samples: number,
	lo = 12,
	hi = 24,
): [number, number][] {
	if (!frames.length) return [];
	const chunks: [number, number][] = [];
	let position = 0;
	while (position < samples) {
		if (samples - position <= hi * rate) {
			chunks.push([position, samples]);
			break;
		}
		const a = Math.floor((position + Math.trunc(lo * rate)) / hop);
		const b = Math.floor((position + Math.trunc(hi * rate)) / hop);
		let quietest = a;
		for (let index = a + 1; index < b; index++)
			if (frames[index]! < frames[quietest]!) quietest = index;
		const cut = quietest * hop + hop / 2;
		chunks.push([position, cut]);
		position = cut;
	}
	return chunks;
}
