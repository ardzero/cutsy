import { createHash } from "node:crypto";
import { join } from "node:path";
import {
	existsSync,
	mkdirSync,
	statSync,
	readFileSync,
	renameSync,
	rmSync,
} from "node:fs";
import type { Store } from "./store";
import type { Tools } from "./tools";
import { StyleSample } from "./style-sample";
import { findCamera } from "./camera-ai";
import { run } from "./process";
export class CreatorCamera {
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		readonly execute = run,
		readonly finder = findCamera,
		readonly now = Date.now,
	) {}
	sources(id: string, limit = 6) {
		if (this.store.entity(id)?.kind !== "creator") throw Error("Creator not found");
		const sample = new StyleSample(this.tools);
		const jobs = this.store
			.jobs()
			.filter((j) => j.kind !== "render" && j.options.creatorId === id)
			.sort((a, b) => b.createdAt - a.createdAt);
		return [...new Set(jobs.flatMap((j) => sample.jobSources(j.id)))].slice(0, limit);
	}
	async frame(id: string) {
		const sources = this.sources(id, 3);
		if (!sources.length) throw Error("No video of this streamer yet.");
		const directory = join(
			this.store.root,
			"creator-cache",
			createHash("sha256").update(id).digest("hex"),
		);
		mkdirSync(directory, { recursive: true });
		const path = join(directory, "cam-frame.jpg");
		if (!existsSync(path) || this.now() - statSync(path).mtimeMs > 6 * 3600_000) {
			const temporary = join(directory, `cam-frame-${crypto.randomUUID()}.jpg`);
			try {
				await this.execute(
					[
						this.tools.path("ffmpeg"),
						"-y",
						"-v",
						"error",
						"-protocol_whitelist",
						"file,pipe",
						"-ss",
						"2",
						"-i",
						sources[0]!,
						"-frames:v",
						"1",
						"-vf",
						"scale=1280:720",
						"-q:v",
						"4",
						temporary,
					],
					{ timeout: 60_000 },
				);
				renameSync(temporary, path);
			} finally {
				rmSync(temporary, { force: true });
			}
		}
		if (statSync(path).size > 2_000_000) throw Error("Camera frame too large");
		return { type: "image/jpeg", data: readFileSync(path).toString("base64") };
	}
	async find(id: string) {
		const sources = this.sources(id, 6);
		if (!sources.length)
			throw Error("Clip a video or live stream of this streamer first.");
		return this.finder(this.tools, sources, AbortSignal.timeout(120_000), undefined, 12);
	}
}
