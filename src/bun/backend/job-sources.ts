import { findOffset } from "./media/offset";
import { readPCM16 } from "./brain/wav";
import { youtubeRoutes } from "./media/routes";
import { abortableWait } from "./pipeline/wait";
import { neededHeight } from "./render-layout";
import { legacyLook } from "../../shared/templates";
import {
	existsSync,
	readdirSync,
	rmSync,
	statSync,
	realpathSync,
	renameSync,
	lstatSync,
} from "node:fs";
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
		readonly wait = abortableWait,
	) {
		this.media = media ?? new Media(tools);
	}
	// Re-read under the write lock after media work. A newer revision owns its own source.
	private currentClip(expected: Clip) {
		const current = this.store.clip(expected.id);
		if (
			!current ||
			current.revision !== expected.revision ||
			current.state === "dropped" ||
			current.retainedSource?.path !== expected.retainedSource?.path
		)
			return;
		return current;
	}
	private markShrunk(clip: Clip, target?: string) {
		return this.store.db
			.transaction(() => {
				const current = this.currentClip(clip);
				const source = current?.retainedSource;
				if (!current || !source || this.store.clipInUse(current.id)) return 0;
				let freed = 0;
				if (target) {
					const bytes = statSync(source.path).size;
					const next = statSync(target).size;
					renameSync(target, source.path);
					freed = Math.max(0, bytes - next);
				}
				this.store.saveClip({ ...current, retainedSource: { ...source, shrunk: true } });
				return freed;
			})
			.immediate();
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
			.filter(
				(name) => name.startsWith("source.") && !/\.(json|txt|part|ytdl)$/.test(name),
			)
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
		const audio =
			clip.revision === 1 &&
			typeof job.checkpoint.audio === "string" &&
			existsSync(job.checkpoint.audio)
				? job.checkpoint.audio
				: undefined;
		const start = Math.max(0, clip.start - 8);
		const end = Math.min(
			Number(job.checkpoint.duration) || clip.end + 8,
			clip.end + (audio ? 22 : 8),
		);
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
			!audio,
		);
		const info = await this.media.probe(source, signal);
		if (start + info.duration < clip.end - 0.1)
			throw new Error("The fetched source section is too short");
		const offset = audio ? await this.match(audio, source, start, signal) : start;
		signal.throwIfAborted();
		this.store.db
			.transaction(() => {
				const current = this.currentClip(clip);
				if (!current)
					throw new DOMException("Clip changed while fetching its source", "AbortError");
				current.retainedSource = {
					path: source,
					start: offset,
					end: offset + info.duration,
				};
				current.start = Math.max(current.start, offset);
				current.end = Math.min(current.end, offset + info.duration);
				this.store.saveClip(current);
				Object.assign(clip, current);
			})
			.immediate();
		return { source, offset };
	}
	async fetch(job: Job, clip: Clip, signal: AbortSignal) {
		let failure: unknown;
		for (const wait of [0, 20000, 60000]) {
			if (wait) {
				await this.wait(wait, signal);
				youtubeRoutes.reset();
			}
			signal.throwIfAborted();
			try {
				return await this.resolve(job, clip, signal);
			} catch (error) {
				signal.throwIfAborted();
				if (error instanceof Error && error.name === "AbortError") throw error;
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
				made.push({ clip, path, start, end });
				await run(
					[
						this.tools.path("ffmpeg"),
						"-y",
						"-v",
						"error",
						"-ss",
						String(start),
						"-t",
						String(end - start),
						"-i",
						source,
						"-c",
						"copy",
						"-avoid_negative_ts",
						"make_zero",
						path,
					],
					{ signal, timeout: 900000 },
				);
				signal.throwIfAborted();
				const offset = await this.match(source, path, start, signal);
				signal.throwIfAborted();
				made.at(-1)!.start = offset;

				const info = await this.media.probe(path, signal);
				if (info.duration < clip.end - start - 0.1)
					throw new Error("Retained source section is too short");
				made.at(-1)!.end = made.at(-1)!.start + info.duration;
			}
			signal.throwIfAborted();
			this.store.db
				.transaction(() => {
					for (const piece of made) {
						const current = this.currentClip(piece.clip);
						if (!current || current.state !== "succeeded")
							throw Error("Clip changed during cleanup");
						this.store.saveClip({
							...current,
							retainedSource: { path: piece.path, start: piece.start, end: piece.end },
						});
					}
				})
				.immediate();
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
		const folder = join(this.store.root, "jobs", job.id);
		for (const name of readdirSync(folder).filter((name) =>
			/\.(part|ytdl)$/.test(name),
		)) {
			const path = join(folder, name);
			if (this.owned(job, path) && !lstatSync(path).isSymbolicLink()) {
				const bytes = statSync(path).size;
				rmSync(path);
				freed += bytes;
			}
		}
		return freed;
	}
	async match(full: string, part: string, expected: number, signal: AbortSignal) {
		const folder = join(this.store.root, "tmp", `match-${crypto.randomUUID()}`);
		const { mkdirSync } = await import("node:fs");
		mkdirSync(folder);
		const base = Math.max(0, expected - 20);
		try {
			await this.media.audio(full, join(folder, "full.wav"), signal, base, 70);
			signal.throwIfAborted();
			await this.media.audio(part, join(folder, "part.wav"), signal, 0, 30);
			signal.throwIfAborted();
			const hay = readPCM16(await Bun.file(join(folder, "full.wav")).arrayBuffer());
			signal.throwIfAborted();
			const needle = readPCM16(await Bun.file(join(folder, "part.wav")).arrayBuffer());
			signal.throwIfAborted();
			return base + findOffset(hay, needle, expected - base);
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	}
	async shrinkStretches(job: Job, signal: AbortSignal): Promise<number> {
		if (
			process.env.CUTSY_TIDY !== "1" ||
			Date.now() - job.createdAt < 3 * 86400000 ||
			["queued", "running"].includes(job.state)
		)
			return 0;
		let freed = 0;
		for (const clip of this.store.clips(job.id)) {
			const source = clip.retainedSource;
			if (
				!source ||
				source.shrunk ||
				!existsSync(source.path) ||
				this.store.clipInUse(clip.id)
			)
				continue;
			const info = await this.media.probe(source.path, signal);
			signal.throwIfAborted();
			if (info.height <= 1080) {
				this.markShrunk(clip);
				continue;
			}
			const target = source.path.replace(/\.mp4$/, ".1080.mp4");
			try {
				await run(
					[
						this.tools.path("ffmpeg"),
						"-y",
						"-v",
						"error",
						"-i",
						source.path,
						"-map",
						"0",
						"-vf",
						"scale=-2:1080",
						"-c:v",
						"libx264",
						"-preset",
						"veryfast",
						"-crf",
						"20",
						"-c:a",
						"copy",
						target,
					],
					{ signal, timeout: 1800000 },
				);
				signal.throwIfAborted();
				const after = await this.media.probe(target, signal);
				signal.throwIfAborted();
				if (Math.abs(after.duration - info.duration) > 0.1)
					throw new Error("Shrunk section changed duration");
				freed += this.markShrunk(clip, target);
			} finally {
				rmSync(target, { force: true });
			}
		}
		return freed;
	}

	async housekeep(signal: AbortSignal) {
		const out = { videos: 0, recordings: 0, bytes: 0 };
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
			if (
				job.checkpoint.recover ||
				job.checkpoint.resume ||
				job.checkpoint.remake ||
				["queued", "running"].includes(job.state) ||
				this.store
					.clips(job.id)
					.some(
						(clip) =>
							["queued", "running"].includes(clip.state) || this.store.clipInUse(clip.id),
					)
			)
				continue;
			if (job.kind === "live") {
				const folder = join(this.store.root, "jobs", job.id, "buffer");
				if (existsSync(folder) && !lstatSync(folder).isSymbolicLink()) {
					const used = new Set([
						...this.store.clips().map((clip) => clip.retainedSource?.path),
						...this.store.jobs().map((job) => job.checkpoint.source),
					]);
					let bytes = 0;
					for (const name of readdirSync(folder)) {
						const path = join(folder, name),
							info = lstatSync(path);
						if (used.has(path) || !info.isFile() || info.isSymbolicLink()) continue;
						signal.throwIfAborted();
						rmSync(path);
						bytes += info.size;
					}
					if (bytes) {
						out.recordings++;
						out.bytes += bytes;
					}
				}
			}

			try {
				out.bytes += await this.shrinkStretches(job, signal);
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
