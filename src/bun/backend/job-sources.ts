import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Clip, Job } from "../../shared/model";
import { legacyLook } from "../../shared/templates";
import { Media } from "./media";
import { findOffset, youtubeRoutes } from "./media/helpers";
import { abortableWait } from "./pipeline/stages";
import { neededHeight } from "./render-layout";
import { readPCM16 } from "./speech";
import type { Store } from "./store";
import type { Tools } from "./tools";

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
				const current = this.store.clip(clip.id);
				if (
					!current ||
					current.revision !== clip.revision ||
					current.state === "dropped" ||
					current.retainedSource?.path !== clip.retainedSource?.path
				)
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

	async match(full: string, part: string, expected: number, signal: AbortSignal) {
		const folder = join(this.store.root, "tmp", `match-${crypto.randomUUID()}`);
		mkdirSync(folder, { recursive: true });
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
}
