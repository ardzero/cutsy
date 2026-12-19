import { Creators } from "./creators";
import { writeClipMetadata } from "./clip-metadata";
import { optionsSchema, wordSchema } from "../../shared/model";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
	jobRequestSchema,
	type JobResponse,
	type TextChanges,
	type RenderChanges,
} from "../../shared/jobs";
import type { Clip, Word } from "../../shared/model";
import type { Store } from "./store";
import type { Templates } from "./templates";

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
	const out: NonNullable<Clip["draft"]> = {};
	if (!value) return;
	if (value.words !== undefined)
		out.words = wordSchema.array().max(20000).parse(value.words);
	for (const key of ["hook", "style", "layout", "template"] as const) {
		if (key in value)
			out[key] = Array.from(String(value[key]))
				.slice(0, key === "hook" ? 60 : 20)
				.join("");
	}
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
		const names: Record<string, string> = {
			max_clips: "maxClips",
			min_len: "minLength",
			max_len: "maxLength",
			lang: "language",
			cap_lang: "captionLanguage",
			hook_text: "hookText",
			description_text: "descriptionText",
		};
		for (const key of [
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
			if (key in fields) base[key] = fields[key];
		for (const [old, key] of Object.entries(names))
			if (old in fields) base[key] = fields[old];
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
			.filter((job) => job.options.creatorId === creatorId)) {
			const candidates = [
				job.checkpoint.source,
				...this.store
					.clips(job.id)
					.reverse()
					.map((clip) => clip.retainedSource?.path),
			];
			const folder = join(this.store.root, "jobs", job.id, "buffer");
			if (existsSync(folder))
				candidates.push(
					...readdirSync(folder)
						.filter((name) => name.endsWith(".ts"))
						.sort()
						.slice(-limit)
						.map((name) => join(folder, name)),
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
		if (
			this.store.jobs().some((job) => job.kind === "cleanup" && job.state === "running")
		)
			throw new Error("Wait for source housekeeping to finish");
		const busy = this.store
			.jobs()
			.some(
				(job) =>
					job.kind === "render" &&
					job.checkpoint.clipId === clip.id &&
					["running", "queued"].includes(job.state),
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
		// Edits describe the pre-trim transcript, even if the same request extends the clip.
		if (changes.words) {
			const edits = clip.transcriptEdits ?? [];
			const overlapping = edits.filter(
				(edit) => edit.start <= clip.end && edit.end >= clip.start,
			);
			const preserved = overlapping.flatMap((edit) =>
				edit.words.filter(
					(word) => word.s < clip.start - 0.05 || word.s >= clip.end - 0.05,
				),
			);
			updated.transcriptEdits = [
				...edits.filter((edit) => !overlapping.includes(edit)),
				{
					start: Math.min(clip.start, ...overlapping.map((edit) => edit.start)),
					end: Math.max(clip.end, ...overlapping.map((edit) => edit.end)),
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
		if (request.type === "housekeep")
			return {
				jobId: this.store.createJob(
					"",
					"cleanup",
					optionsSchema.parse({}),
					"Source housekeeping",
				).id,
			};
		if (request.type === "restyle") {
			this.restyle();
			return {};
		}
		if (request.type === "queue") {
			const jobs = this.store
				.jobs()
				.filter((job) => job.kind !== "render" && job.kind !== "live");
			const waiting = jobs
				.filter((job) => job.state === "queued")
				.sort((a, b) => a.createdAt - b.createdAt);
			const running = jobs.filter((job) => job.state === "running").length;
			return {
				queue: {
					epoch: this.store.queueEpoch(),
					busy: waiting.length + running,
					waiting: waiting.length,
					running,
					etaSeconds: Math.round(
						this.store
							.clips()
							.filter((clip) => clip.state === "queued" || clip.state === "running")
							.length *
							(this.store
								.clips()
								.reduce(
									(out, clip) =>
										out + this.store.get<number>(`internal.clipSeconds.${clip.id}`, 0),
									0,
								) /
								Math.max(
									1,
									this.store.clips().filter((clip) => clip.state === "succeeded").length,
								)),
					),
					ahead: Object.fromEntries(waiting.map((job, index) => [job.id, index])),
				},
			};
		}
		if (request.type === "sources")
			return {
				sourceJobIds: this.store
					.jobs()
					.filter(
						(job) =>
							job.options.creatorId === request.creatorId &&
							typeof job.checkpoint.source === "string" &&
							existsSync(job.checkpoint.source),
					)
					.slice(0, request.limit)
					.map((job) => job.id),
			};
		if (request.type === "spoken") {
			const clip = this.clip(request.id);
			const words = this.store.get<Word[]>(`internal.transcript.${clip.jobId}`, []);
			return {
				spoken: words
					.filter((word) => clip.start - 0.5 <= word.s && word.s <= clip.end + 0.5)
					.map((word) => word.w)
					.join(" "),
			};
		}
		if (request.type === "text" || request.type === "postText") {
			const changes = request.changes;
			const clip = this.store.db
				.transaction(() => {
					const clip = this.clip(request.id);
					if (changes.title !== undefined)
						clip.title = Array.from(changes.title).slice(0, 100).join("");
					if (changes.description !== undefined)
						clip.description = Array.from(changes.description).slice(0, 2000).join("");
					if (changes.hashtags !== undefined)
						clip.hashtags =
							request.type === "postText"
								? (Array.isArray(changes.hashtags)
										? changes.hashtags
										: changes.hashtags.split(/\s+/u)
									)
										.slice(0, 50)
										.map((value) => wordTag(value, 30))
										.filter(Boolean)
										.slice(0, 8)
								: textTags(changes.hashtags);
					if (
						request.type === "postText" &&
						clip.hashtags_in_description &&
						!clip.fixedDescription &&
						Object.keys(changes).length
					) {
						const description = clip.description
							.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "")
							.trim();
						clip.description =
							`${description}\n\n${clip.hashtags.map((tag) => `#${tag}`).join(" ")}`
								.trim()
								.slice(0, 2000);
					}
					if (changes.draft !== undefined) clip.draft = cleanDraft(changes.draft);
					this.store.saveClip(clip);
					return clip;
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
