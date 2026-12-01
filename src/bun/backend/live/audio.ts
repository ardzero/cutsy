import { closeSync, existsSync, openSync, readSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { atomicJson, readJson } from "./capture";

const stateSchema = z.object({
	part: z.number().int().positive(),
	index: z.number().int().nonnegative(),
	offset: z
		.number()
		.int()
		.nonnegative()
		.refine((value) => value % 2 === 0),
	samples: z.number().int().nonnegative(),
	files: z.array(
		z.object({
			name: z.string().regex(/^p\d+_a\d+\.pcm$/),
			start: z.number().int().nonnegative(),
		}),
	),
});

/** Checkpoint only after the consumer has durably saved its transcript/pending samples. */
export class LiveAudio {
	private state: z.infer<typeof stateSchema>;
	constructor(
		readonly directory: string,
		part = 1,
	) {
		const raw = readJson(join(directory, "audio.json"));
		this.state =
			raw === null
				? stateSchema.parse({ part, index: 0, offset: 0, samples: 0, files: [] })
				: stateSchema.parse(raw);
	}
	get samples() {
		return this.state.samples;
	}
	beginPart(part: number) {
		if (!Number.isSafeInteger(part) || part <= this.state.part)
			throw Error("Invalid next audio part");
		this.state.part = part;
		this.state.index = 0;
		this.state.offset = 0;
		atomicJson(join(this.directory, "audio.json"), this.state);
	}
	get part() {
		return this.state.part;
	}
	private name(index: number) {
		return `p${String(this.state.part).padStart(2, "0")}_a${String(index).padStart(5, "0")}.pcm`;
	}
	async follow(consume: (pcm: Buffer, sampleStart: number) => Promise<void>) {
		let bytes = 0;
		while (true) {
			const name = this.name(this.state.index);
			const path = join(this.directory, name);
			const more = existsSync(join(this.directory, this.name(this.state.index + 1)));
			if (!existsSync(path)) return bytes;
			const descriptor = openSync(path, "r");
			try {
				while (true) {
					const chunk = Buffer.alloc(32000);
					const length = readSync(descriptor, chunk, 0, chunk.length, this.state.offset);
					const whole = length - (length % 2);
					if (!whole) break;
					await consume(chunk.subarray(0, whole), this.state.samples);
					if (!this.state.files.some((file) => file.name === name))
						this.state.files.push({ name, start: this.state.samples });
					this.state.offset += whole;
					this.state.samples += whole / 2;
					bytes += whole;
					atomicJson(join(this.directory, "audio.json"), this.state);
				}
			} finally {
				closeSync(descriptor);
			}
			if (!more) return bytes;
			this.state.index++;
			this.state.offset = 0;
			atomicJson(join(this.directory, "audio.json"), this.state);
		}
	}
	trim(savedSample: number) {
		if (
			!Number.isSafeInteger(savedSample) ||
			savedSample < 0 ||
			savedSample > this.state.samples
		)
			throw Error("Invalid saved audio position");
		while (this.state.files.length > 1 && this.state.files[1]!.start <= savedSample) {
			const file = this.state.files[0]!;
			const path = join(this.directory, file.name);
			if (existsSync(path)) unlinkSync(path);
			this.state.files.shift();
		}
		atomicJson(join(this.directory, "audio.json"), this.state);
	}
}
