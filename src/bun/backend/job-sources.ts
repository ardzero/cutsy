import { youtubeRoutes } from "./media/routes";
import { abortableWait } from "./pipeline/wait";
import { neededHeight } from "./render-layout";
import { legacyLook } from "../../shared/templates";
import { existsSync, readdirSync, rmSync, statSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { run } from "./process";
import { Media } from "./media";
import type { Store } from "./store";
import type { Tools } from "./tools";
import type { Clip, Job } from "../../shared/model";

/** Source retention is opt-in and only removes files owned by a finished job. */
export class JobSources {
	readonly media: Media;
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		media?: Media,
	) {
		this.media = media ?? new Media(tools);
	}
	private owned(job: Job, path: string) {
		if (!existsSync(path)) return false;
		return (
			dirname(realpathSync(path)) === realpathSync(join(this.store.root, "jobs", job.id))
		);
	}
	files(job: Job) {
		const folder = join(this.store.root, "jobs", job.id);
		if (!existsSync(folder)) return [];
		const candidates = readdirSync(folder)
			.filter((name) => /^source\./.test(name) && !/\.(json|txt|part|ytdl)$/.test(name))
			.map((name) => join(folder, name));
		if (typeof job.checkpoint.source === "string") candidates.push(job.checkpoint.source);
		return [...new Set(candidates)].filter(
			(path) => this.owned(job, path) && statSync(path).isFile(),
		);
	}
	async resolve(
		job: Job,
		clip: Clip,
		signal: AbortSignal,
	): Promise<{ source: string; offset: number }> {
		if (clip.retainedSource && existsSync(clip.retainedSource.path))
			return { source: clip.retainedSource.path, offset: clip.retainedSource.start };
		if (typeof job.checkpoint.source === "string" && existsSync(job.checkpoint.source))
			return { source: job.checkpoint.source, offset: 0 };
		if (job.kind === "file" && existsSync(job.source))
			return { source: job.source, offset: 0 };
		if (job.kind !== "url")
			throw new Error("The original video is no longer available. Import it again.");
		const start = Math.max(0, clip.start - 8);
		const end = Math.min(Number(job.checkpoint.duration) || clip.end + 8, clip.end + 8);
		const source = await this.media.downloadSection(
			job.source,
			join(this.store.root, "jobs", job.id),
			`${clip.id}.source`,
			start,
			end,
			signal,
			neededHeight(
				job.options.style.look ??
					legacyLook(job.options.style.preset, job.options.style.layout),
			),
			true,
		);
		const info = await this.media.probe(source, signal);
		if (start + info.duration < clip.end - 0.1)
			throw new Error("The fetched source section is too short");
		clip.retainedSource = { path: source, start, end: start + info.duration };
		this.store.saveClip(clip);
		return { source, offset: start };
	}
	async fetch(job: Job, clip: Clip, signal: AbortSignal) {
		let failure: unknown;
		for (const wait of [0, 20000, 60000]) {
			if (wait) {
				await abortableWait(wait, signal);
				youtubeRoutes.reset();
			}
			signal.throwIfAborted();
			try {
				return await this.resolve(job, clip, signal);
			} catch (error) {
				signal.throwIfAborted();
				failure = error;
			}
		}
		throw failure;
	}

	async slim(job: Job, signal: AbortSignal): Promise<number> {
		if (
			process.env.CUTSY_TIDY !== "1" ||
			job.kind === "live" ||
			job.kind === "render" ||
			["queued", "running"].includes(job.state)
		)
			return 0;
		const clips = this.store.clips(job.id);
		if (clips.some((clip) => !["succeeded", "dropped"].includes(clip.state))) return 0;
		if (!clips.length && Date.now() - job.updatedAt < 3 * 86400000) return 0;
		const files = this.files(job);
		if (!files.length) return 0;
		const source =
			typeof job.checkpoint.source === "string" && existsSync(job.checkpoint.source)
				? job.checkpoint.source
				: files[0]!;
		const made: Array<{ clip: Clip; path: string; start: number; end: number }> = [];
		try {
			for (const clip of clips) {
				if (
					clip.state !== "succeeded" ||
					(clip.retainedSource && existsSync(clip.retainedSource.path))
				)
					continue;
				const start = Math.max(0, clip.start - 8),
					end = Math.min(Number(job.checkpoint.duration) || clip.end + 8, clip.end + 8);
				const path = join(this.store.root, "jobs", job.id, `${clip.id}.retained.mp4`);
				// Exact cuts trade encoding time for stable clocks and avoid retaining full audio for correlation.
				made.push({ clip, path, start, end });
				await run(
					[
						this.tools.path("ffmpeg"),
						"-v",
						"error",
						"-y",
						"-ss",
						String(start),
						"-i",
						source,
						"-t",
						String(end - start),
						"-c:v",
						"libx264",
						"-preset",
						"veryfast",
						"-crf",
						"18",
						"-c:a",
						"aac",
						path,
					],
					{ signal, timeout: 900000 },
				);
				const info = await this.media.probe(path, signal);
				if (info.duration < clip.end - start - 0.1)
					throw new Error("Retained source section is too short");
				made.at(-1)!.end = start + info.duration;
			}
			signal.throwIfAborted();
			this.store.db.transaction(() => {
				for (const piece of made)
					this.store.saveClip({
						...(this.store.clip(piece.clip.id) ?? piece.clip),
						retainedSource: { path: piece.path, start: piece.start, end: piece.end },
					});
			})();
		} catch (error) {
			for (const piece of made) rmSync(piece.path, { force: true });
			throw error;
		}
		let freed = 0;
		for (const file of files) {
			signal.throwIfAborted();
			if (!this.owned(job, file)) continue;
			const bytes = statSync(file).size;
			rmSync(file);
			freed += bytes;
		}
		return freed;
	}
	async housekeep(signal: AbortSignal) {
		const out = { videos: 0, bytes: 0 };
		if (process.env.CUTSY_TIDY !== "1") return out;
		for (const job of this.store.jobs()) {
			signal.throwIfAborted();
			if (
				this.store
					.jobs()
					.some(
						(render) =>
							render.kind === "render" &&
							["queued", "running"].includes(render.state) &&
							this.store.clip(String(render.checkpoint.clipId))?.jobId === job.id,
					)
			)
				continue;
			try {
				const bytes = await this.slim(job, signal);
				if (bytes) {
					out.bytes += bytes;
					out.videos++;
				}
			} catch (error) {
				signal.throwIfAborted();
				this.store.event(
					"Source kept",
					error instanceof Error ? error.message : String(error),
				);
			}
		}
		return out;
	}
}
