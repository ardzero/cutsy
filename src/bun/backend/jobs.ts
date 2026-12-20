import {
	existsSync,
	lstatSync,
	readdirSync,
	realpathSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import {
	jobRequestSchema,
	type JobResponse,
	type RenderChanges,
	type TextChanges,
} from "../../shared/jobs";
import {
	optionsSchema,
	wordSchema,
	type Clip,
	type Job,
	type Word,
} from "../../shared/model";
import { Creators } from "./creators";
import type { Store } from "./store";
import type { Templates } from "./templates";

// User-facing process errors omit machine paths and downloader developer notes.
export const friendly = (error: unknown, limit = 600): string => {
	const message = error instanceof Error ? error.message : String(error);
	if (/no video formats found/i.test(message))
		return "The site didn't hand over this video's picture and sound. If it's a live stream that has only just started or ended, try again in a few minutes.".slice(
			-limit,
		);
	const cleaned =
		message
			.replace(/[;.]?\s*please report this issue on[\s\S]*/i, "")
			.replace(/^\s*ERROR:\s*(?:\[[^\]]*\]\s*(?:[\w-]+:\s*)?)?/, "")
			.trim() || message;
	return cleaned
		.slice(-limit)
		.replace(/(?:[A-Za-z]:)?[\\/][^\s'"<>]*[\\/][^\s'"<>]+/g, "[file]");
};

export const writeClipMetadata = (root: string, clip: Clip) => {
	if (!clip.file || !existsSync(clip.file)) return;
	const file = realpathSync(clip.file);
	const rel = relative(realpathSync(root), file);
	if (rel.startsWith("..") || isAbsolute(rel)) return;
	const side = join(dirname(file), `${clip.id}.json`);
	const temp = `${side}.${crypto.randomUUID()}.tmp`;
	try {
		writeFileSync(
			temp,
			JSON.stringify(
				{
					title: clip.title,
					description: clip.description,
					hashtags: clip.hashtags,
					hook: clip.hook,
					start: clip.start,
					end: clip.end,
					score: clip.score,
				},
				null,
				1,
			),
		);
		renameSync(temp, side);
	} finally {
		rmSync(temp, { force: true });
	}
};

const wordTag = (value: unknown, limit: number) =>
	Array.from(String(value).replace(/[^\p{L}\p{N}_]/gu, ""))
		.slice(0, limit)
		.join("");

export const textTags = (value: TextChanges["hashtags"]): string[] => {
	const raw = Array.isArray(value)
		? value
		: (value || "").replaceAll(",", " ").split(/\s+/u);
	const out: string[] = [];
	for (const item of raw) {
		const tag = wordTag(item, 40);
		if (tag && !out.some((old) => old.toLowerCase() === tag.toLowerCase())) out.push(tag);
	}
	return out.slice(0, 30);
};

export const cleanDraft = (value: TextChanges["draft"]): Clip["draft"] => {
	if (!value) return;
	const out: NonNullable<Clip["draft"]> = {};
	if (value.words !== undefined)
		out.words = wordSchema.array().max(20000).parse(value.words);
	for (const key of ["hook", "style", "layout", "template"] as const)
		if (key in value)
			out[key] = Array.from(String(value[key]))
				.slice(0, key === "hook" ? 60 : 20)
				.join("");
	for (const key of ["start", "end"] as const) {
		if (!(key in value) || value[key] === null || typeof value[key] === "object")
			continue;
		const number = Number(value[key]);
		if (Number.isFinite(number) && number >= 0) out[key] = Math.round(number * 100) / 100;
	}
	return Object.keys(out).length ? out : undefined;
};

export class Jobs {
	constructor(
		readonly store: Store,
		readonly templates: Templates,
	) {}

	options(raw: unknown) {
		const overrides =
			raw && typeof raw === "object" && !Array.isArray(raw)
				? (raw as Record<string, unknown>)
				: {};
		const creator =
			typeof overrides.creatorId === "string"
				? this.store.entity(overrides.creatorId)
				: undefined;
		const creators = new Creators(this.store);
		const requestedKey =
			typeof overrides.campaignId === "string"
				? overrides.campaignId.replace(/^campaign-/, "")
				: "";
		const inheritedKey =
			typeof creator?.data.campaign_use === "string" ? creator.data.campaign_use : "";
		// Streamer imports omit the choice. An explicit null means "No campaign".
		const key = overrides.campaignId === null ? "" : requestedKey || inheritedKey;
		const legacy = this.store.entity(key);
		const campaign = creators.campaign(key);
		const legacyRules =
			legacy?.kind === "campaign" && legacy.data.ready !== false
				? (legacy.data.rules as Record<string, unknown>)
				: {};
		const fields: Record<string, unknown> = {
			...(creator ? creators.settingsFor(creator.id, key) : campaign?.rules),
			...legacyRules,
		};
		const base: Record<string, unknown> = {};
		const aliases: Record<string, string> = {
			max_clips: "maxClips",
			min_len: "minLength",
			max_len: "maxLength",
			lang: "language",
			cap_lang: "captionLanguage",
			hook_text: "hookText",
			description_text: "descriptionText",
		};
		for (const k of [
			"maxClips",
			"minLength",
			"maxLength",
			"language",
			"captionLanguage",
			"captions",
			"hookText",
			"descriptionText",
			"focus",
		])
			if (k in fields) base[k] = fields[k];
		for (const [old, k] of Object.entries(aliases))
			if (old in fields) base[k] = fields[old];
		const selected = this.templates.pick(
			typeof overrides.templateId === "string" ? overrides.templateId : undefined,
			creator?.data,
		);
		const combined = { ...optionsSchema.parse({}), ...base, ...overrides };
		if (!combined.captionLanguage) combined.captionLanguage = "auto";
		if (
			!("minLength" in overrides) &&
			!("maxLength" in overrides) &&
			Number(combined.minLength) >= Number(combined.maxLength)
		)
			combined.minLength = Math.max(5, Number(combined.maxLength) - 5);
		return optionsSchema.parse({
			...combined,
			campaignId: campaign?.key ?? (legacy?.kind === "campaign" ? legacy.id : null),
			style: {
				...(overrides.style as Record<string, unknown> | undefined),
				look: selected.look,
			},
		});
	}

	sourceFiles(creatorId: string, limit = 8) {
		const out: string[] = [];
		for (const job of this.store
			.jobs()
			.filter((j) => j.options.creatorId === creatorId)) {
			const candidates = [
				job.checkpoint.source,
				...this.store
					.clips(job.id)
					.reverse()
					.map((c) => c.retainedSource?.path),
			];
			const folder = join(this.store.root, "jobs", job.id, "buffer");
			if (existsSync(folder))
				candidates.push(
					...readdirSync(folder)
						.filter((n) => n.endsWith(".ts"))
						.sort()
						.slice(-limit)
						.map((n) => join(folder, n)),
				);
			for (const path of candidates)
				if (typeof path === "string" && existsSync(path) && !out.includes(path))
					out.push(path);
			if (out.length >= limit) break;
		}
		return out.slice(0, limit);
	}

	private clip(id: string) {
		const clip = this.store.clip(id);
		if (!clip) throw new Error("Clip not found");
		return clip;
	}

	private enqueue(clip: Clip) {
		const parent = this.store.job(clip.jobId);
		if (!parent) throw new Error("Video not found");
		const busy = this.store
			.jobs()
			.some(
				(j) =>
					j.kind === "render" &&
					j.checkpoint.clipId === clip.id &&
					["running", "queued"].includes(j.state),
			);
		if (busy || clip.state === "running" || ["running", "queued"].includes(parent.state))
			throw new Error("Wait for the current work to finish");
		this.store.saveClip(clip);
		const job = this.store.createJob(
			parent.source,
			"render",
			parent.options,
			`Render: ${clip.title}`,
		);
		this.store.patchJob(job.id, { checkpoint: { clipId: clip.id } });
	}

	private change(clip: Clip, changes: RenderChanges): Clip {
		const parent = this.store.job(clip.jobId)!;
		const start = Math.max(
			clip.retainedSource?.start ?? 0,
			Math.round((changes.start ?? clip.start) * 100) / 100,
		);
		const end = Math.min(
			clip.retainedSource?.end ?? Infinity,
			Math.round((changes.end ?? clip.end) * 100) / 100,
		);
		if (end - start < 3 || end - start > 180)
			throw new Error("A clip can be 3 to 180 seconds long");
		const duration = Number(parent.checkpoint.duration);
		if (!Number.isFinite(duration) || end > duration)
			throw new Error("Clip extends past the source video");
		const template = changes.templateId
			? this.templates.get(changes.templateId)
			: undefined;
		if (changes.templateId && !template)
			throw new Error("That style is no longer available");
		const { templateId: _ignored, ...fields } = changes;
		const updated: Clip = {
			...clip,
			...fields,
			start,
			end,
			asked: true,
			revision: clip.revision + 1,
			state: "queued",
			error: null,
		};
		if (changes.words) {
			const edits = clip.transcriptEdits ?? [];
			const overlapping = edits.filter((e) => e.start <= clip.end && e.end >= clip.start);
			const preserved = overlapping.flatMap((e) =>
				e.words.filter((w) => w.s < clip.start - 0.05 || w.s >= clip.end - 0.05),
			);
			updated.transcriptEdits = [
				...edits.filter((e) => !overlapping.includes(e)),
				{
					start: Math.min(clip.start, ...overlapping.map((e) => e.start)),
					end: Math.max(clip.end, ...overlapping.map((e) => e.end)),
					words: [...preserved, ...changes.words].sort((a, b) => a.s - b.s),
				},
			];
		}
		if (template) updated.style = { ...updated.style, look: template.look };
		if (changes.hashtags) updated.hashtags = textTags(changes.hashtags);
		delete updated.draft;
		return updated;
	}

	restyle() {
		this.store.db.transaction(() => {
			for (const job of this.store.jobs()) {
				if (job.kind === "render" || !["queued", "running"].includes(job.state)) continue;
				const creator = job.options.creatorId
					? this.store.entity(job.options.creatorId)
					: undefined;
				const picked = this.templates.pick(job.options.templateId, creator?.data);
				job.options.style = { ...job.options.style, look: picked.look };
				job.options.templateId = picked.id;
				this.store.saveJob(job);
				for (const clip of this.store.clips(job.id)) {
					if (clip.state !== "queued") continue;
					this.store.saveClip({ ...clip, style: { ...clip.style, look: picked.look } });
				}
			}
		})();
	}

	handle(raw: unknown): JobResponse {
		const request = jobRequestSchema.parse(raw);
		if (request.type === "queue") {
			const jobs = this.store
				.jobs()
				.filter((j) => j.kind !== "render" && j.kind !== "live");
			const waiting = jobs
				.filter((j) => j.state === "queued")
				.sort((a, b) => a.createdAt - b.createdAt);
			const running = jobs.filter((j) => j.state === "running").length;
			const clips = this.store.clips();
			const pending = clips.filter(
				(c) => c.state === "queued" || c.state === "running",
			).length;
			const done = clips.filter((c) => c.state === "succeeded").length;
			const avgSec =
				clips.reduce(
					(sum, c) => sum + this.store.get<number>(`internal.clipSeconds.${c.id}`, 0),
					0,
				) / Math.max(1, done);
			return {
				queue: {
					epoch: this.store.queueEpoch(),
					busy: waiting.length + running,
					waiting: waiting.length,
					running,
					etaSeconds: Math.round(pending * avgSec),
					ahead: Object.fromEntries(waiting.map((j, i) => [j.id, i])),
				},
			};
		}
		if (request.type === "sources")
			return {
				sourceJobIds: this.store
					.jobs()
					.filter(
						(j) =>
							j.options.creatorId === request.creatorId &&
							typeof j.checkpoint.source === "string" &&
							existsSync(j.checkpoint.source),
					)
					.slice(0, request.limit)
					.map((j) => j.id),
			};
		if (request.type === "spoken") {
			const clip = this.clip(request.id);
			const words = this.store.get<Word[]>(`internal.transcript.${clip.jobId}`, []);
			return {
				spoken: words
					.filter((w) => clip.start - 0.5 <= w.s && w.s <= clip.end + 0.5)
					.map((w) => w.w)
					.join(" "),
			};
		}
		if (request.type === "text" || request.type === "postText") {
			const changes = request.changes;
			const clip = this.store.db
				.transaction(() => {
					const c = this.clip(request.id);
					if (changes.title !== undefined)
						c.title = Array.from(changes.title).slice(0, 100).join("");
					if (changes.description !== undefined)
						c.description = Array.from(changes.description).slice(0, 2000).join("");
					if (changes.hashtags !== undefined)
						c.hashtags =
							request.type === "postText"
								? (Array.isArray(changes.hashtags)
										? changes.hashtags
										: changes.hashtags.split(/\s+/u)
									)
										.slice(0, 50)
										.map((v) => wordTag(v, 30))
										.filter(Boolean)
										.slice(0, 8)
								: textTags(changes.hashtags);
					if (
						request.type === "postText" &&
						c.hashtags_in_description &&
						!c.fixedDescription &&
						Object.keys(changes).length
					) {
						const desc = c.description.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "").trim();
						c.description = `${desc}\n\n${c.hashtags.map((t) => `#${t}`).join(" ")}`
							.trim()
							.slice(0, 2000);
					}
					if (changes.draft !== undefined) c.draft = cleanDraft(changes.draft);
					this.store.saveClip(c);
					return c;
				})
				.immediate();
			try {
				writeClipMetadata(this.store.root, clip);
			} catch {
				this.store.event(
					"Metadata sidecar unavailable",
					"The clip text is saved in the library.",
				);
			}
			return { clip };
		}
		if (request.type !== "render" && request.type !== "duplicate")
			throw new Error("Unknown clip request");
		return this.store.db
			.transaction(() => {
				const clip = this.clip(request.id);
				const original =
					request.type === "duplicate"
						? {
								...structuredClone(clip),
								id: crypto.randomUUID(),
								file: null,
								renderedRevision: 0,
							}
						: clip;
				const updated = this.change(original, request.changes);
				this.enqueue(updated);
				return { clip: updated };
			})
			.immediate();
	}
}

export const publicClip = (clip: Clip): Clip => {
	const {
		retainedSource: _source,
		heard: _heard,
		transcriptEdits: _edited,
		captionCache: _captions,
		translationCache: _translations,
		...out
	} = clip;
	return {
		...out,
		...(_source && { trimBounds: { start: _source.start, end: _source.end } }),
		error: out.error ? friendly(out.error) : null,
		file: clip.file ? clip.id : null,
	};
};

const PUBLIC_CHECKPOINT_KEYS =
	"duration live width height spokenLanguage transcriptFrom doneBlocks picked transcribed campaign campaignKey".split(
		" ",
	);

export const publicJob = (job: Job, ahead?: number, held = false): Job => {
	const checkpoint: Record<string, unknown> = {};
	for (const k of PUBLIC_CHECKPOINT_KEYS)
		if (k in job.checkpoint) checkpoint[k] = job.checkpoint[k];
	let stage = job.stage;
	if (job.state === "queued" && ahead !== undefined) {
		if (ahead)
			stage = `${held ? "High demand right now" : "Waiting in line"}: ${ahead} video${ahead === 1 ? "" : "s"} ahead of yours`;
		else if (held) stage = "High demand right now: yours is next";
	}
	return {
		...job,
		error: job.error ? friendly(job.error) : null,
		source: job.kind === "url" ? job.source : "",
		checkpoint,
		stage,
	};
};

export const publicResult = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(publicResult);
	if (!value || typeof value !== "object") return value;
	const obj = value as Record<string, unknown>;
	if (typeof obj.jobId === "string" && typeof obj.revision === "number")
		return publicClip(value as Clip);
	if (typeof obj.source === "string" && typeof obj.kind === "string" && obj.checkpoint)
		return publicJob(value as Job);
	return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, publicResult(v)]));
};

export const inside = (folder: string, path: string) => {
	const rel = relative(folder, resolve(path));
	return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

const rejectLinks = (path: string) => {
	const info = lstatSync(path);
	if (info.isSymbolicLink()) throw new Error("Refusing to delete a symbolic link");
	if (info.isDirectory()) for (const n of readdirSync(path)) rejectLinks(join(path, n));
};

export const deleteJobFiles = (store: Store, id: string) => {
	const job = store.job(id);
	if (!job || ["queued", "running"].includes(job.state) || job.stage === "Stopping")
		throw new Error("Cancel the job before deleting it");
	const root = realpathSync(store.root);
	const jobsDir = join(root, "jobs");
	const folder = resolve(jobsDir, id);
	if (!inside(jobsDir, folder) || id.includes("/") || id.includes("\\"))
		throw new Error("Invalid job directory");
	if (lstatSync(jobsDir).isSymbolicLink())
		throw new Error("Refusing a linked jobs directory");
	const clips = store.clips(id);
	const ids = new Set(clips.map((c) => c.id));
	if (store.posts().some((p) => ids.has(p.clipId) && p.state !== "cancelled"))
		throw new Error("Keep posted assets to preserve history");
	if (clips.some((c) => store.clipInUse(c.id)))
		throw new Error("This video's assets are in use");
	if (
		store
			.jobs()
			.some(
				(j) =>
					j.kind === "render" &&
					ids.has(String(j.checkpoint.clipId)) &&
					["queued", "running"].includes(j.state),
			)
	)
		throw new Error("Cancel all clip renders before deleting this video");
	if (
		store
			.clips()
			.some(
				(c) =>
					c.jobId !== id &&
					[c.file, c.retainedSource?.path].some((p) => p && inside(folder, p)),
			)
	)
		throw new Error("Another clip uses this video's assets");
	if (
		store
			.jobs()
			.some(
				(j) =>
					j.id !== id &&
					typeof j.checkpoint.source === "string" &&
					inside(folder, j.checkpoint.source),
			)
	)
		throw new Error("Another job uses this video's source");
	if (!existsSync(folder)) return;
	rejectLinks(folder);
	if (!inside(root, realpathSync(folder)))
		throw new Error("Job directory is outside the workspace");
	rmSync(folder, { recursive: true });
};
