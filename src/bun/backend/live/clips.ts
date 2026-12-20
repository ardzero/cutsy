import { randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import type { Clip, Job, Options, Pick, Word } from "../../../shared/model";
import type { AIClient } from "../ai";
import { describeClip } from "../brain/captions";
import { Creators } from "../creators";
import { Jobs } from "../jobs";
import { abortableWait } from "../pipeline/stages";
import { run } from "../process";
import type { Speech } from "../speech";
import type { Store } from "../store";
import { Templates } from "../templates";
import type { Tools } from "../tools";
import { clipSpan, type RollingBuffer } from "./buffer";
import type { LiveRecorder } from "./session";

export const activeFor = (store: Store, creatorId: string) =>
	store
		.jobs()
		.find(
			(j) =>
				j.kind === "live" &&
				j.options.creatorId === creatorId &&
				["queued", "running"].includes(j.state),
		);

/** Persist future settings without rewriting any existing clip or its render snapshot. */
export const followCampaign = (store: Store, creatorId: string, regroup?: () => void) => {
	const job = activeFor(store, creatorId);
	const creators = new Creators(store);
	const creator = creators.get(creatorId);
	if (!job || !creator) return;
	const options = new Jobs(store, new Templates(store)).options({ creatorId });
	const settings = creators.settingsFor(creatorId, creator.campaign_use);
	store.patchJob(job.id, {
		options,
		checkpoint: {
			...job.checkpoint,
			campaignKey: options.campaignId ?? "",
			liveSettings: settings,
		},
	});
	regroup?.();
	return store.job(job.id);
};

export interface LiveClipSettings {
	options: Options;
	campaignKey: string;
	extras: ReturnType<Creators["clipExtras"]>;
	hashtags: string[];
}

const pinLogo = (
	store: Store,
	jobId: string,
	clipId: string,
	snapshot: LiveClipSettings,
) => {
	if (!snapshot.extras.logo) return;
	const dir = join(store.root, "jobs", jobId, "clips");
	mkdirSync(dir, { recursive: true });
	const path = join(dir, `${clipId}.logo${extname(snapshot.extras.logo.path)}`);
	if (snapshot.extras.logo.path !== path) copyFileSync(snapshot.extras.logo.path, path);
	snapshot.extras.logo.path = path;
};

export const captureLiveClipSettings = (
	store: Store,
	job: Job,
	tags: string[],
	clipId?: string,
): LiveClipSettings => {
	const current = store.job(job.id) ?? job;
	const creators = new Creators(store);
	const campaignKey = String(
		current.checkpoint.campaignKey ?? current.options.campaignId ?? "",
	);
	const snapshot: LiveClipSettings = {
		options: structuredClone(current.options),
		campaignKey,
		extras: creators.clipExtras(campaignKey),
		hashtags: creators.withTags(tags, campaignKey),
	};
	if (clipId) pinLogo(store, current.id, clipId, snapshot);
	return snapshot;
};

export const liveClipSettings = (store: Store, clipId: string) =>
	store.get<LiveClipSettings | null>(`internal.liveClipSettings.${clipId}`, null);

export const saveLiveClipSettings = (
	store: Store,
	clipId: string,
	settings: LiveClipSettings,
) => {
	const snapshot = structuredClone(settings);
	const clip = store.clip(clipId);
	if (clip) pinLogo(store, clip.jobId, clipId, snapshot);
	store.set(`internal.liveClipSettings.${clipId}`, snapshot);
	return snapshot;
};

export const manualSpan = (samples: number, videoClock: number, seconds: number) => {
	if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 600)
		throw Error("Invalid manual clip length");
	const audioEnd = samples / 16000;
	const end = videoClock > 0 ? Math.min(audioEnd, videoClock) : audioEnd;
	if (end < 5) throw Error("Nothing has been recorded yet.");
	return { start: Math.max(0, end - seconds), end };
};

export const retainLiveClip = async (
	buffer: RollingBuffer,
	start: number,
	end: number,
	output: string,
	ffmpeg: string,
	signal?: AbortSignal,
	execute: typeof run = run,
) => {
	const lease = buffer.lease(start, end);
	const id = randomUUID();
	const list = join(buffer.directory, `${id}.concat`);
	const temporary = join(dirname(output), `${id}.ts`);
	try {
		signal?.throwIfAborted();
		mkdirSync(dirname(output), { recursive: true });
		writeFileSync(list, lease.segments.map((s) => `file '${s.name}'\n`).join(""));
		await execute(
			[
				ffmpeg,
				"-nostdin",
				"-v",
				"error",
				"-f",
				"concat",
				"-safe",
				"1",
				"-i",
				list,
				"-map",
				"0:v:0",
				"-map",
				"0:a:0?",
				"-c",
				"copy",
				"-f",
				"mpegts",
				temporary,
			],
			{ signal, timeout: 120000 },
		);
		signal?.throwIfAborted();
		renameSync(temporary, output);
		return {
			path: output,
			start: lease.segments[0]!.start,
			end: lease.segments.at(-1)!.end,
		};
	} finally {
		rmSync(list, { force: true });
		rmSync(temporary, { force: true });
		lease.release();
	}
};

export const alignLiveAudio = (
	heard: readonly Word[],
	words: readonly Word[],
	guess: number,
	duration: number,
) => {
	const key = (w: string) =>
		w
			.toLowerCase()
			.replace(/[ً-ْٰـ]/g, "")
			.replace(/[^\p{L}\p{N}]/gu, "");
	const at = new Map<string, number[]>();
	for (const w of words) {
		if (w.s < guess - 90 || w.s > guess + duration + 90) continue;
		const k = key(w.w);
		const list = at.get(k) ?? [];
		list.push(w.s);
		at.set(k, list);
	}
	const votes = heard
		.flatMap((w) => {
			const k = key(w.w);
			if ([...k].length < 3) return [];
			return (at.get(k) ?? [])
				.map((t) => t - w.s)
				.filter((off) => Math.abs(off - guess) <= 90);
		})
		.sort((a, b) => a - b);
	let best: number[] = [];
	let first = 0;
	for (let i = 0; i < votes.length; i++) {
		while (votes[i]! - votes[first]! > 1) first++;
		if (i - first + 1 > best.length) best = votes.slice(first, i + 1);
	}
	if (best.length < 4) return guess;
	const mid = Math.floor(best.length / 2);
	return best.length % 2 ? best[mid]! : (best[mid - 1]! + best[mid]!) / 2;
};

export const cutAlignedLiveClip = async (
	span: { start: number; end: number },
	initialFix: number,
	cut: (
		start: number,
		end: number,
	) => Promise<{ path: string; start: number; end: number }>,
	align: (
		source: { path: string; start: number; end: number },
		guess: number,
	) => Promise<number>,
	saveFix: (fix: number) => void,
) => {
	let fix = initialFix;
	for (let attempt = 0; attempt < 2; attempt++) {
		const source = await cut(Math.max(0, span.start - fix), Math.max(0, span.end - fix));
		const offset = await align(source, source.start + fix);
		fix = offset - source.start;
		saveFix(fix);
		const aligned = {
			...source,
			start: Math.round(offset * 100) / 100,
			end: Math.round((offset + source.end - source.start) * 100) / 100,
		};
		if (attempt || (aligned.start <= span.start + 1 && aligned.end >= span.end - 1))
			return aligned;
		rmSync(source.path, { force: true });
	}
	throw Error("Unable to retain live clip");
};

export const submitLiveClip = async (
	store: Store,
	tools: Tools,
	job: Job,
	recorder: LiveRecorder,
	signal: AbortSignal,
	finished = false,
	dependencies?: { speech: Speech; ai: AIClient },
) => {
	const command = store.db
		.query<{ id: string; seconds: number }, [string]>(
			"SELECT id,seconds FROM live_commands WHERE job_id=? AND kind='clip' AND state='queued' ORDER BY rowid LIMIT 1",
		)
		.get(job.id);
	if (!command) return;
	try {
		const live = store.job(job.id)?.checkpoint.live as { elapsed?: number } | undefined;
		const pick = store.get<Pick | null>(`internal.livePick.${command.id}`, null);
		const span =
			pick ??
			manualSpan(
				(live?.elapsed ?? 0) * 16000,
				recorder.buffer.clock.state.clock,
				command.seconds,
			);
		const settings = captureLiveClipSettings(
			store,
			job,
			pick?.hashtags ?? [],
			command.id,
		);
		const effective = settings.options;
		const cut = async (start: number, end: number) => {
			const began = Date.now();
			let movedAt = began;
			let seen = recorder.buffer.clock.state.clock;
			while (!finished && Date.now() - began < 150000) {
				const recording = await recorder.scan();
				const clock = recorder.buffer.clock.state.clock;
				if (!recording || clock >= end + 22) break;
				if (clock > seen + 0.5) {
					movedAt = Date.now();
					seen = clock;
				} else if (Date.now() - movedAt > 20000) break;
				await abortableWait(1000, signal);
			}
			const segments = recorder.buffer.segments;
			return retainLiveClip(
				recorder.buffer,
				Math.max(segments[0]?.start ?? start, start - 8),
				Math.min(segments.at(-1)?.end ?? end, end + 22),
				join(store.root, "jobs", job.id, "clips", `${command.id}.src.ts`),
				tools.path("ffmpeg"),
				signal,
			);
		};
		const source = await cutAlignedLiveClip(
			span,
			store.get<number>(`internal.liveClockFix.${job.id}`, 0),
			cut,
			async (src, guess) => {
				if (!dependencies) return guess;
				try {
					const folder = join(store.root, "jobs", job.id, "clips", `${command.id}-align`);
					mkdirSync(folder, { recursive: true });
					const heard = await dependencies.speech.transcribe(
						src.path,
						folder,
						src.end - src.start,
						job.options.language || "en",
						signal,
						() => {},
					);
					return alignLiveAudio(
						heard,
						store.get<Word[]>(`internal.transcript.${job.id}`, []),
						guess,
						src.end - src.start,
					);
				} catch {
					signal.throwIfAborted();
					return guess;
				}
			},
			(fix) => store.set(`internal.liveClockFix.${job.id}`, fix),
		);
		const description =
			!pick && dependencies
				? await describeClip(
						dependencies.ai,
						{
							mode: "manual",
							title: job.title,
							text: store
								.get<Word[]>(`internal.transcript.${job.id}`, [])
								.filter((w) => w.s >= span.start && w.s < span.end)
								.map((w) => w.w)
								.join(" "),
						},
						signal,
					)
				: undefined;
		const aligned = clipSpan(span, source.start, source.end);
		if (!aligned || aligned[1] - aligned[0] < 3)
			throw Error("That part of the stream was not recorded");
		const clip: Clip = {
			...description,
			...pick,
			id: command.id,
			jobId: job.id,
			start: aligned[0],
			end: aligned[1],
			retainedSource: source,
			score: pick?.score ?? description?.score ?? 0,
			category: pick?.category ?? description?.category ?? "other",
			hook: effective.hookText || pick?.hook || description?.hook || "",
			title: pick?.title ?? description?.title ?? `Clip from ${job.title}`,
			description:
				effective.descriptionText || pick?.description || description?.description || "",
			hashtags: settings.hashtags,
			highlight_words: pick?.highlight_words ?? description?.highlight_words ?? [],
			reason: pick?.reason ?? "Clipped by hand",
			asked: !pick,
			words: [],
			style: effective.style,
			state: "queued",
			error: null,
			revision: 1,
			renderedRevision: 0,
			file: null,
		};
		store.db.transaction(() => {
			store.saveClip(clip);
			saveLiveClipSettings(store, clip.id, settings);
			store.set(`internal.liveMadeAt.${clip.id}`, Date.now());
			store.set(`internal.liveLastClip.${job.id}`, Date.now());
			const render = store.createJob(job.source, "render", effective, clip.title);
			store.patchJob(render.id, { checkpoint: { clipId: clip.id } });
			store.db
				.query("UPDATE live_commands SET state='succeeded' WHERE id=?")
				.run(command.id);
		})();
	} catch (error) {
		if (signal.aborted) throw error;
		store.db
			.query("UPDATE live_commands SET state='failed',error=? WHERE id=?")
			.run(String(error), command.id);
	}
};
