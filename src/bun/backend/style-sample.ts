import {
	existsSync,
	statSync,
	readFileSync,
	readdirSync,
	renameSync,
	rmSync,
} from "node:fs";
import { join } from "node:path";
import type { Tools } from "./tools";
import { run } from "./process";
import { Media } from "./media";
import { findCamera } from "./camera-ai";

export class StyleSample {
	private pending?: Promise<{
		video: string;
		picture: string;
		blur: string;
		version: number;
	}>;
	constructor(readonly tools: Tools) {}
	jobSources(jobId: string) {
		const job = this.tools.store.job(jobId);
		if (!job) return [];
		const paths: unknown[] = [
			job.checkpoint.source,
			...this.tools.store
				.clips(jobId)
				.filter((c) => c.state === "succeeded")
				.reverse()
				.map((c) => c.file),
		];
		const buffer = join(this.tools.store.root, "jobs", jobId, "buffer");
		if (job.state !== "running" && existsSync(buffer))
			paths.push(
				...readdirSync(buffer)
					.filter((f) => f.endsWith(".ts"))
					.map((f) => join(buffer, f))
					.sort((a, b) => statSync(b).size - statSync(a).size)
					.slice(0, 4),
			);
		return paths.filter((p): p is string => typeof p === "string" && existsSync(p));
	}
	sources(jobId?: string) {
		const jobs = this.tools.store
			.jobs()
			.filter((j) => j.kind !== "render")
			.sort((a, b) => b.createdAt - a.createdAt);
		let paths: string[] = [];
		for (const job of jobs) {
			if (job.id === jobId) paths = [...this.jobSources(job.id), ...paths];
			else paths.push(...this.jobSources(job.id).slice(0, 2));
			if (paths.length >= 12 && !jobId) break;
		}
		return [...new Set(paths)].slice(0, 12);
	}
	videos() {
		const picked = this.tools.store.get("styleSamplePick", "");
		return this.tools.store
			.jobs()
			.filter((j) => j.kind !== "render" && this.jobSources(j.id).length)
			.sort((a, b) => b.createdAt - a.createdAt)
			.slice(0, 40)
			.map((j) => ({
				id: j.id,
				title: j.title || "Video",
				kind: j.kind,
				streamer: j.options.creatorId
					? this.tools.store.entity(j.options.creatorId)?.name || ""
					: "",
				created: j.createdAt,
				thumbId: `thumb-${j.id}`,
				picked: j.id === picked,
				live: j.kind === "live" && j.state === "running",
			}));
	}
	async videoThumb(jobId: string) {
		const job = this.tools.store.job(jobId);
		if (!job) return null;
		const out = join(this.tools.store.root, "jobs", jobId, "style-thumb.jpg");
		if (existsSync(out)) return out;
		for (const src of this.jobSources(jobId).slice(0, 3)) {
			try {
				await run(
					[
						this.tools.path("ffmpeg"),
						"-y",
						"-v",
						"error",
						"-ss",
						"1",
						"-i",
						src,
						"-frames:v",
						"1",
						"-vf",
						"scale=480:-2",
						"-q:v",
						"5",
						out,
					],
					{ timeout: 60000 },
				);
				if (existsSync(out) && statSync(out).size > 1000) return out;
			} catch {}
		}
		return null;
	}
	async sampleCam() {
		const video = join(this.tools.store.root, "style-sample.mp4"),
			marker = join(this.tools.store.root, "style-sample.txt");
		if (
			existsSync(video) &&
			this.tools.store.get<number>("styleSampleCamVersion", 0) !== 2
		) {
			const source = existsSync(marker) ? readFileSync(marker, "utf8") : "";
			await this.detectCamera(video, source === "synthetic-v2", source);
		}
		return this.tools.store.get<import("../../shared/templates").Box | null>(
			"styleSampleCam",
			null,
		);
	}

	version() {
		const path = join(this.tools.store.root, "style-sample.mp4");
		return existsSync(path) ? Math.floor(statSync(path).mtimeMs / 1000) : 0;
	}
	async pick(jobId: string) {
		if (!this.tools.store.job(jobId) || !this.jobSources(jobId).length)
			throw new Error("That video can't be used for previews.");
		if (this.pending) await this.pending;
		this.tools.store.set("styleSamplePick", jobId);
		this.tools.store.set("styleSampleCam", null);
		rmSync(join(this.tools.store.root, "style-sample.txt"), { force: true });
		return this.sample();
	}
	sample() {
		if (this.pending) return this.pending;
		this.pending = this.make().finally(() => {
			this.pending = undefined;
		});
		return this.pending;
	}
	private async detectCamera(video: string, synthetic: boolean, source = "") {
		try {
			this.tools.store.set(
				"styleSampleCam",
				synthetic
					? null
					: await findCamera(
							this.tools,
							[source && existsSync(source) ? source : video],
							AbortSignal.timeout(120000),
							undefined,
							12,
						),
			);
			this.tools.store.set("styleSampleCamVersion", 2);
		} catch (error) {
			this.tools.store.set("styleSampleCam", null);
			this.tools.store.event("Camera detection unavailable", String(error));
		}
	}
	private async make() {
		const root = this.tools.store.root,
			video = join(root, "style-sample.mp4"),
			picture = join(root, "style-sample.jpg"),
			blur = join(root, "style-sample-blur.jpg"),
			marker = join(root, "style-sample.txt"),
			tmp = join(root, "style-sample.tmp.mp4");
		const candidates = this.sources(this.tools.store.get("styleSamplePick", ""));
		if (
			[video, picture, blur, marker].every(existsSync) &&
			statSync(video).size > 20000
		) {
			const was = readFileSync(marker, "utf8");
			if (
				(was === "synthetic-v2" && !candidates.length) ||
				(was !== "synthetic-v2" && existsSync(was))
			) {
				if (this.tools.store.get<number>("styleSampleCamVersion", 0) !== 2)
					await this.detectCamera(video, was === "synthetic-v2", was);
				return { video, picture, blur, version: this.version() };
			}
		}
		this.tools.path("ffmpeg");
		let failure = "";
		const make = async (args: string[]) => {
			rmSync(tmp, { force: true });
			try {
				await run(
					[
						this.tools.path("ffmpeg"),
						"-y",
						"-v",
						"error",
						...args,
						"-an",
						"-vf",
						"scale=640:360:force_original_aspect_ratio=increase,crop=640:360,fps=24",
						"-c:v",
						"libx264",
						"-preset",
						"veryfast",
						"-crf",
						"28",
						"-pix_fmt",
						"yuv420p",
						"-movflags",
						"+faststart",
						tmp,
					],
					{ timeout: 120000 },
				);
				return existsSync(tmp) && statSync(tmp).size > 20000;
			} catch (cause) {
				failure = String(cause);
				return false;
			}
		};
		let key = "synthetic-v2",
			ok = false;
		for (const src of candidates) {
			let duration: number;
			try {
				duration = (await new Media(this.tools).probe(src)).duration;
			} catch {
				continue;
			}
			if (duration < 3) continue;
			const start =
				duration > 12 ? Math.max(0, Math.min(duration * 0.3, duration - 11)) : 0;
			if (await make(["-ss", start.toFixed(1), "-t", "10", "-i", src])) {
				key = src;
				ok = true;
				break;
			}
		}
		if (
			!ok &&
			!(await make([
				"-f",
				"lavfi",
				"-i",
				"testsrc2=s=1280x720:r=24:d=10,drawbox=x=80:y=55:w=240:h=180:color=0x36465D:t=fill,drawbox=x=145:y=85:w=90:h=95:color=0xD9AA82:t=fill,drawbox=x=115:y=180:w=150:h=55:color=0x496991:t=fill,drawbox=x=920:y=490:w=220:h=140:color=white:t=6",
			]))
		)
			throw new Error(
				`Couldn't make the style preview video: ${failure || "ffmpeg produced no usable output"}`,
			);
		renameSync(tmp, video);
		await this.detectCamera(video, key === "synthetic-v2", key);
		await run(
			[
				this.tools.path("ffmpeg"),
				"-y",
				"-v",
				"error",
				"-ss",
				"0",
				"-i",
				video,
				"-frames:v",
				"1",
				"-q:v",
				"4",
				picture,
			],
			{ timeout: 60000 },
		);
		await run(
			[
				this.tools.path("ffmpeg"),
				"-y",
				"-v",
				"error",
				"-i",
				picture,
				"-vf",
				"scale=96:54,boxblur=6:2,eq=brightness=-0.14:saturation=1.15,scale=320:180",
				"-q:v",
				"5",
				blur,
			],
			{ timeout: 60000 },
		);
		await Bun.write(marker, key);
		return { video, picture, blur, version: this.version() };
	}
}
