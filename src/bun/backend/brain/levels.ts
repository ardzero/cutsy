// Adapted from reference media.loudness_per_second. Copyright (c) 2026 reference contributors. MIT.
export class PCMLevels {
	private lowByte: number | undefined;
	private samples = 0;
	private sum = 0;
	private readonly levels: number[] = [];
	push(bytes: Uint8Array) {
		for (const byte of bytes) {
			if (this.lowByte === undefined) {
				this.lowByte = byte;
				continue;
			}
			const raw = this.lowByte | (byte << 8);
			this.lowByte = undefined;
			const sample = (raw >= 32768 ? raw - 65536 : raw) / 32768;
			this.sum += sample * sample;
			this.samples++;
			if (this.samples === 16000) {
				this.levels.push(20 * Math.log10(Math.sqrt(this.sum / 16000 + 1e-10)));
				this.samples = 0;
				this.sum = 0;
			}
		}
	}
	result(): number[] {
		return this.levels.length ? [...this.levels] : [0];
	}
}
