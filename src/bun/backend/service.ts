import { verificationLiveSource } from "./live/verification";
import { describeClip } from "./brain/description";
import { friendly } from "./safe";
import { ProviderRequests } from "./provider-requests";
import { creatorRequestSchema, type CreatorResult } from "../../shared/creators";
import { discoverRequestSchema, type DiscoverResult } from "../../shared/discover";
import { campaignRequestSchema, type CampaignResult } from "../../shared/campaigns";
import { CreatorRoutes } from "./creator-routes";
import { Artwork } from "./artwork";
import { ProfileMetadata } from "./profile-metadata";
import { Campaigns } from "./campaigns";
import { Creators } from "./creators";
import { Discover } from "./discover";
import { Profiles } from "./profiles";
import { profileRequestSchema, type ProfileResult } from "../../shared/profiles";
import { publicClip, publicJob, publicResult } from "./job-public";
import { deleteJobFiles } from "./job-delete";
import { Jobs } from "./jobs";
import { Maintenance } from "./maintenance";
import { basename, join } from "node:path";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import {
	actionSchema,
	optionsSchema,
	type Action,
	type ActionResult,
	type Snapshot,
	type Clip,
} from "../../shared/model";
import { Renderer } from "./render";
import { analysisRequestSchema, type AnalysisResult } from "../../shared/analysis";
import { planSplit } from "./split-plan";
import { findCamera } from "./camera-ai";
import { motionMap, staticRanges, rejectStatic } from "./quality";
import { StyleSample } from "./style-sample";
import { Templates } from "./templates";
import { AIClient } from "./ai";
import { validateSourceUrl, Media } from "./media";
import { ImportDrafts } from "./imports";
import type { Store } from "./store";
import type { Tools } from "./tools";
export interface NativeServices {
	pickFiles(): Promise<string[]>;
	pickFolder(): Promise<string | null>;
	openPath(path: string): void;
}
export class AppService {
	readonly requests = new ProviderRequests();
	async creator(raw: unknown): Promise<CreatorResult> {
		const input = creatorRequestSchema.parse(raw);
		if (["follow", "brandLogo", "logo", "cameraFind"].includes(input.action))
			this.requests.check(`creator:${input.action}`, 20, 600000);
		if (["update", "addCampaign", "editCampaign"].includes(input.action))
			this.requests.check(`creator:${input.action}`, 60, 600000);
		if (input.action === "delete") this.requests.check("creator:delete", 30, 600000);
		return this.creatorRoutes.handle(input);
	}
	async discovery(raw: unknown): Promise<DiscoverResult> {
		const input = discoverRequestSchema.parse(raw);
		if (input.action !== "image" && input.action !== "catalog")
			this.requests.check(
				input.action === "search" ? "search" : "discover",
				input.action === "search" ? 30 : 40,
				60000,
			);
		return input.action === "search"
			? this.requests.lookup(() => this.discover.handle(input))
			: this.discover.handle(input);
	}
	async campaign(raw: unknown): Promise<CampaignResult> {
		const input = campaignRequestSchema.parse(raw);
		if (input.action === "list" || input.action === "detail")
			this.requests.check(
				`campaign:${input.action}`,
				input.action === "list" ? 30 : 60,
				60000,
			);
		return this.campaigns.handle(input);
	}
	readonly creatorRoutes: CreatorRoutes;
	readonly creators: Creators;
	readonly profiles: Profiles;
	readonly discover: Discover;
	readonly campaigns: Campaigns;
	async profile(raw: unknown): Promise<ProfileResult> {
		const request = profileRequestSchema.parse(raw);
		if (request.action === "preview") {
			this.requests.check("preview", 12, 60000);
			return this.requests.lookup(() => this.profiles.handle(request));
		}
		if (request.action === "avatar")
			return this.profiles.avatar(this.store, request.creatorId, request.platform);
		return request.action === "refresh"
			? this.profiles.refresh(this.store, request.creatorId, request.force)
			: this.profiles.handle(request);
	}
	readonly jobs: Jobs;
	readonly maintenance: Maintenance;
	readonly ai: AIClient;
	clipDescription(raw: import("../../shared/clip-description").ClipDescriptionRequest) {
		return describeClip(this.ai, raw, new AbortController().signal);
	}
	readonly templates: Templates;
	readonly styleSample: StyleSample;
	readonly imports: ImportDrafts;
	constructor(
		readonly store: Store,
		readonly tools: Tools,
		readonly native: NativeServices,
	) {
		const metadata = new ProfileMetadata(tools);
		this.profiles = new Profiles(
			undefined,
			(url) => metadata.read(url),
			Date.now,
			(url) => metadata.read(url, true),
		);
		const artwork = new Artwork(tools);
		this.discover = new Discover(this.profiles, artwork.shrink.bind(artwork));
		this.campaigns = new Campaigns(this.discover);
		this.maintenance = new Maintenance(store, native);
		this.ai = new AIClient(store);
		this.templates = new Templates(store);
		this.creators = new Creators(store, tools);
		this.creatorRoutes = new CreatorRoutes(
			store,
			this.creators,
			this.profiles,
			this.campaigns,
			async (id) => {
				const result = await this.action({ type: "deleteJob", id });
				if (!result.ok) throw Error(result.error);
			},
		);
		this.jobs = new Jobs(store, this.templates);
		this.styleSample = new StyleSample(tools);
		const media = new Media(tools);
		this.imports = new ImportDrafts(
			store,
			native.pickFiles.bind(native),
			media.preview.bind(media),
		);
	}
	async videoAnalysis(raw: unknown): Promise<AnalysisResult> {
		const input = analysisRequestSchema.parse(raw);
		const job = this.store.job(input.jobId);
		const source = job?.checkpoint.source;
		if (typeof source !== "string" || !existsSync(source))
			throw new Error("Source video unavailable");
		const signal = AbortSignal.timeout(900000);
		const media = new Media(this.tools);
		const info = await media.probe(source, signal);
		if (input.end > info.duration) throw new Error("Range exceeds source duration");
		if (input.mode === "camera")
			return { camera: await findCamera(this.tools, [source], signal) };
		if (input.mode === "speakers")
			return {
				speakers: await planSplit(
					this.tools,
					source,
					input.start,
					input.end,
					info.width,
					info.height,
					signal,
				),
			};
		const ranges = staticRanges(await motionMap(this.tools, source, signal));
		return {
			staticRanges: ranges,
			rejected: rejectStatic(input.start, input.end, ranges),
		};
	}
	async snapshot(): Promise<Snapshot> {
		const waiting = this.store
			.jobs()
			.filter((job) => job.state === "queued" && ["file", "url"].includes(job.kind))
			.sort((a, b) => a.createdAt - b.createdAt);
		const positions = new Map(waiting.map((job, index) => [job.id, index]));
		return {
			queueEpoch: this.store.queueEpoch(),
			jobs: this.store
				.jobs()
				.map((job) =>
					publicJob(
						job,
						positions.get(job.id),
						this.store.get("internal.loadBusy", false),
					),
				),
			clips: this.store
				.clips()
				.filter((clip) => clip.state !== "dropped")
				.map(publicClip),
			creators: this.store.entities("creator"),
			templates: this.store.entities("template"),
			campaigns: this.store.entities("campaign"),
			accounts: this.store.entities("account"),
			posts: this.store.posts(),
			events: this.store.events(),
			usage: this.store.usages(),
			settings: this.store.settings(),
			tools: this.tools.status(),
			storage: this.store.storage(),
			ai: await this.ai.public(),
		};
	}
	private requireJob(id: string) {
		const job = this.store.job(id);
		if (!job) throw new Error("Video not found");
		return job;
	}
	private requireClip(id: string) {
		const clip = this.store.clip(id);
		if (!clip) throw new Error("Clip not found");
		return clip;
	}
	private enqueueRender(clip: Clip) {
		const parent = this.requireJob(clip.jobId);
		const job = this.store.createJob(
			parent.source,
			"render",
			parent.options,
			`Render: ${clip.title}`,
		);
		this.store.patchJob(job.id, { checkpoint: { clipId: clip.id } });
	}
	async action(input: Action): Promise<ActionResult> {
		try {
			const parsed = actionSchema.parse(input);
			if (
				"options" in parsed &&
				["importBatch", "importFiles", "importUrl"].includes(parsed.type)
			)
				parsed.options = this.jobs.options((input as { options: unknown }).options);
			return { ok: true, data: publicResult(await this.perform(parsed)) };
		} catch (error) {
			return { ok: false, error: friendly(error) };
		}
	}
	private async perform(action: ReturnType<typeof actionSchema.parse>): Promise<unknown> {
		if (
			["saveClip", "manualClip", "deleteClip", "deleteJob"].includes(action.type) &&
			this.store.jobs().some((job) => job.kind === "cleanup" && job.state === "running")
		)
			throw new Error("Wait for source housekeeping to finish");
		if (
			"options" in action &&
			action.options &&
			["importBatch", "importFiles", "importUrl"].includes(action.type)
		) {
			const creator = action.options.creatorId
				? this.store.entity(action.options.creatorId)
				: undefined;
			const selected = this.templates.pick(
				action.options.templateId,
				creator?.data as { template?: string },
			);
			action.options.style = { ...action.options.style, look: selected.look };
		}
		switch (action.type) {
			case "batchDelete": {
				const results: { id: string; error?: string }[] = [];
				for (const [type, ids] of [
					["deleteClip", action.clipIds],
					["deleteJob", action.jobIds],
				] as const) {
					for (const id of new Set(ids)) {
						const result = await this.action({ type, id });
						results.push({ id, ...(!result.ok ? { error: result.error } : {}) });
					}
				}
				return results;
			}
			case "exportClips": {
				const clips = [...new Set(action.ids)].map((id) => this.requireClip(id));
				if (clips.some((clip) => !clip.file || !existsSync(clip.file)))
					throw Error("Render all selected clips first");
				const folder = await this.native.pickFolder();
				if (!folder) return;
				const targets = clips.map((clip) =>
					join(folder, `Cutsy-${clip.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.mp4`),
				);
				if (targets.some(existsSync))
					throw Error("An export already exists. Choose another folder.");
				clips.forEach((clip, index) => copyFileSync(clip.file!, targets[index]!));
				return targets;
			}
			case "templatePreview": {
				const sample = await this.styleSample.sample();
				const folder = join(this.store.root, "style-previews");
				mkdirSync(folder, { recursive: true });
				const clip: Clip = {
					id: action.id,
					jobId: "style-preview",
					start: 0,
					end: action.duration,
					hook: "A great moment 😭",
					title: "Style preview",
					description: "",
					hashtags: [],
					highlight_words: ["great"],
					score: 0,
					category: "other",
					reason: "",
					words: ["This", "is", "great.", "An", "extraordinary", "moment!"].map(
						(w, i) => ({ w, s: i * 0.35, e: i * 0.35 + 0.3 }),
					),
					style: optionsSchema.parse({}).style,
					state: "queued",
					error: null,
					revision: 1,
					renderedRevision: 0,
					file: null,
				};
				clip.style.look = action.look;
				const video = await new Renderer(this.tools).render(
					sample.video,
					clip,
					folder,
					new AbortController().signal,
					() => {},
				);
				return { id: action.id, video, picture: video.replace(/\.mp4$/, ".jpg") };
			}
			case "analyzeVideo":
				return this.videoAnalysis(action);
			case "templateSampleVideos":
				return this.styleSample.videos();
			case "templateSampleThumb":
				return this.styleSample.videoThumb(action.jobId);
			case "templateSample":
				return await this.styleSample.sample();
			case "templateSamplePick":
				return await this.styleSample.pick(action.jobId);
			case "templateList":
				return {
					...this.templates.all(),
					sample_cam: await this.styleSample.sampleCam(),
					sample_v: this.styleSample.version(),
				};
			case "templateAdd":
				return this.templates.add(action.name, action.look, action.default);
			case "templateEdit":
				return this.templates.edit(action.id, action);
			case "templateDuplicate":
				return this.templates.duplicate(action.id, action.name);
			case "templateDelete":
				this.templates.drop(action.id);
				return { ok: true };
			case "templateDefault":
				this.templates.setDefault(action.id);
				return { ok: true };
			case "pickImportFiles":
				return this.imports.pick(action.existing, action.linkCount);
			case "discardImportFile":
				return this.imports.discard(action.id);
			case "previewImportUrl":
				return this.imports.preview(action.url);
			case "importBatch":
				await this.ai.requireReady();
				return this.imports.queue(action.fileIds, action.urls, action.options);

			case "importFiles": {
				await this.ai.requireReady();
				const paths = await this.native.pickFiles();
				return paths.map((path) =>
					this.store.createJob(path, "file", action.options, basename(path)),
				);
			}
			case "importUrl":
				await this.ai.requireReady();
				return this.store.createJob(
					validateSourceUrl(action.url),
					"url",
					action.options,
					action.url,
				);
			case "cancelJob":
				const cancelling = this.requireJob(action.id);
				if (!["queued", "running"].includes(cancelling.state)) return;
				for (const clip of this.store.clips(
					cancelling.kind === "render" ? undefined : cancelling.id,
				)) {
					if (cancelling.kind === "render" && clip.id !== cancelling.checkpoint.clipId)
						continue;
					if (["queued", "running"].includes(clip.state))
						this.store.saveClip({ ...clip, state: "dropped", error: null });
				}
				this.store.patchJob(action.id, {
					state: "cancelled",
					stage: cancelling.state === "running" ? "Stopping" : "Cancelled",
					error: null,
				});
				return;
			case "retryJob": {
				const job = this.requireJob(action.id);
				if (!["failed", "cancelled"].includes(job.state))
					throw new Error("Only failed or cancelled jobs can be retried");
				if (job.stage === "Stopping")
					throw new Error("Wait for cancellation to finish before retrying");
				this.store.patchJob(job.id, {
					state: "queued",
					error: null,
					stage: "Waiting to retry",
				});
				for (const clip of this.store.clips(job.id))
					if (clip.state === "dropped")
						this.store.saveClip({ ...clip, state: "queued", error: null }, true);
				return;
			}
			case "deleteJob": {
				const job = this.requireJob(action.id);
				if (job.state === "running" || job.state === "queued" || job.stage === "Stopping")
					throw new Error("Cancel the job before removing it");
				const posted = new Set(
					this.store
						.posts()
						.filter((p) => p.state !== "cancelled")
						.map((p) => p.clipId),
				);
				if (this.store.clips(job.id).some((c) => posted.has(c.id)))
					throw new Error(
						"This video has queued or posted clips. Keep it to preserve posting history.",
					);
				deleteJobFiles(this.store, job.id);
				this.store.db.transaction(() => {
					this.store.db.query("DELETE FROM clips WHERE job_id=?").run(job.id);
					this.store.db.query("DELETE FROM live_commands WHERE job_id=?").run(job.id);
					this.store.db.query("DELETE FROM jobs WHERE id=?").run(job.id);
					this.store.bumpQueue();
				})();
				return;
			}
			case "deleteClip": {
				const clip = this.requireClip(action.id);
				const busy = this.store
					.jobs()
					.some(
						(job) =>
							job.kind === "render" &&
							job.checkpoint.clipId === clip.id &&
							["queued", "running"].includes(job.state),
					);
				if (
					busy ||
					clip.state === "running" ||
					["queued", "running"].includes(this.requireJob(clip.jobId).state)
				)
					throw new Error("Cancel the render before removing this clip");
				if (
					this.store
						.posts()
						.some((post) => post.clipId === clip.id && post.state !== "cancelled")
				)
					throw new Error(
						"This clip has queued or posted history. Keep it to preserve that history.",
					);
				this.store.db.query("DELETE FROM clips WHERE id=?").run(clip.id);
				return;
			}

			case "saveClip": {
				const clip = this.requireClip(action.id);
				if (this.store.clipInUse(clip.id))
					throw new Error("Wait for this clip to finish rendering");
				if (action.changes.end <= action.changes.start)
					throw new Error("Clip end must follow its start");
				const parent = this.requireJob(clip.jobId);
				const duration = Number(parent.checkpoint.duration);
				if (action.changes.end > duration + 0.01)
					throw new Error("Clip extends past the source video");
				const updated = {
					...clip,
					...action.changes,
					asked: true,
					revision: clip.revision + 1,
					state: "queued" as const,
					error: null,
				};
				this.store.saveClip(updated);
				if (action.render) this.enqueueRender(updated);
				return updated;
			}
			case "startLive": {
				const creator = action.creatorId
					? this.store.entity(action.creatorId)
					: undefined;
				const requested = action.url ?? String(creator?.data.channel ?? "");
				const url =
					verificationLiveSource(this.store, requested) ?? validateSourceUrl(requested);
				if (
					this.store
						.jobs()
						.some(
							(job) =>
								job.kind === "live" &&
								job.source === url &&
								["queued", "running"].includes(job.state),
						)
				)
					throw Error("This channel is already recording");
				return this.store.createJob(
					url,
					"live",
					this.jobs.options({ ...action.options, creatorId: action.creatorId }),
					creator?.name ?? "Live recording",
				);
			}
			case "resumeLive": {
				const job = this.requireJob(action.id);
				if (job.kind !== "live" || ["queued", "running"].includes(job.state))
					throw Error("Recording cannot be resumed");
				this.store.patchJob(job.id, {
					state: "queued",
					error: null,
					stage: "Resuming recording",
					checkpoint: { ...job.checkpoint, resumeLive: true },
				});
				return this.store.job(job.id);
			}
			case "liveState": {
				const job = this.requireJob(action.id);
				if (job.kind !== "live") throw Error("Recording not found");
				return {
					id: job.id,
					state: job.state,
					...(job.checkpoint.live as object),
					verdicts: this.store
						.get<object[]>(`internal.liveVerdicts.${job.id}`, [])
						.slice()
						.reverse(),
				};
			}
			case "stopLive":
			case "clipLast":
			case "clipLive": {
				const job = this.requireJob(action.id);
				if (job.kind !== "live" || !["queued", "running"].includes(job.state))
					throw Error("Recording is not active");
				if (action.type === "stopLive" && job.options.creatorId) {
					const creator = this.store.entity(job.options.creatorId);
					if (creator)
						this.store.saveEntity({
							...creator,
							data: { ...creator.data, skip_stream: true },
							updatedAt: Date.now(),
						});
				}
				const id = crypto.randomUUID();
				this.store.db
					.query("INSERT INTO live_commands(id,job_id,kind,seconds) VALUES(?,?,?,?)")
					.run(
						id,
						job.id,
						action.type === "stopLive" ? "stop" : "clip",
						"seconds" in action ? action.seconds : null,
					);
				return { commandId: id };
			}
			case "manualClip": {
				const job = this.requireJob(action.jobId);
				const duration = Number(job.checkpoint.duration);
				if (!(action.end > action.start) || action.end > duration)
					throw new Error("Choose a range inside the video");
				const all = this.store.get<Clip["words"]>(`internal.transcript.${job.id}`, []);
				const clip: Clip = {
					id: crypto.randomUUID(),
					jobId: job.id,
					start: action.start,
					end: action.end,
					score: 0,
					category: "other",
					hook: "",
					title: `Clip from ${job.title}`,
					description: "",
					hashtags: [],
					highlight_words: [],
					reason: "Clipped by hand",
					asked: true,
					words: all.filter((w) => w.s >= action.start && w.s < action.end),
					style: job.options.style,
					state: "queued",
					error: null,
					revision: 1,
					renderedRevision: 0,
					file: null,
				};
				this.store.saveClip(clip);
				this.enqueueRender(clip);
				return clip;
			}
			case "saveEntity": {
				const entity = {
					id: action.entity.id ?? crypto.randomUUID(),
					kind: action.entity.kind,
					name: action.entity.name,
					data: action.entity.data,
					updatedAt: Date.now(),
				};
				if (entity.kind === "template") optionsSchema.parse({ style: entity.data });
				this.store.saveEntity(entity);
				if (entity.kind === "template") this.templates.migrate();
				return entity;
			}
			case "deleteEntity":
				this.store.db.query("DELETE FROM entities WHERE id=?").run(action.id);
				return;
			case "saveSettings": {
				const allowed = new Set([
					"theme",
					"setupDone",
					"notifications",
					"keepAwake",
					"reduceTransparency",
					"translucency",
					"skipStatic",
					"sidebarCollapsed",
					"paused",
					"publicUrl",
					"googleClientId",
					"instagramClientId",
					"tiktokClientId",
					"dayLimit",
					"gapMinutes",
					"autoUpdate",
					"language",
				]);
				for (const [key, value] of Object.entries(action.settings)) {
					if (!allowed.has(key)) throw new Error(`Unknown setting: ${key}`);
					if (["skipStatic", "keepAwake"].includes(key) && typeof value !== "boolean")
						throw new Error("skipStatic must be a boolean");
					if (
						key === "translucency" &&
						(typeof value !== "number" || value < 0 || value > 100)
					)
						throw new Error("translucency must be a number from 0 to 100");
				}
				this.store.db.transaction(() => {
					for (const [key, value] of Object.entries(action.settings))
						this.store.set(key, value);
				})();
				return;
			}
			case "saveAI":
				return this.ai.save(
					{
						provider: action.provider as Parameters<AIClient["save"]>[0]["provider"],
						models: action.models,
						baseUrl: action.baseUrl,
					},
					action.key,
				);
			case "listModels":
				return this.ai.models(undefined, action.draft);
			case "testAI":
				return this.ai.test();
			case "readEvents":
				this.store.db.exec("UPDATE events SET read=1");
				return;
			case "openStorage":
				this.native.openPath(this.store.root);
				return;
			case "pickStorage": {
				const path = await this.native.pickFolder();
				if (path) this.store.set("internal.nextStorage", path);
				return path;
			}
			case "openClip": {
				const clip = this.requireClip(action.id);
				if (!clip.file || !existsSync(clip.file))
					throw new Error("Render this clip first");
				this.native.openPath(clip.file);
				return;
			}
			case "exportClip": {
				const clip = this.requireClip(action.id);
				if (!clip.file || !existsSync(clip.file))
					throw new Error("Render this clip first");
				const folder = await this.native.pickFolder();
				if (!folder) return;
				const safeName =
					clip.title.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 100) || "Cutsy clip";
				const target = join(folder, `${safeName}-${clip.id.slice(0, 8)}.mp4`);
				if (existsSync(target))
					throw new Error("That export already exists. Choose another folder.");
				copyFileSync(clip.file, target);
				return target;
			}
			case "installSpeech":
				return this.tools.install(action.id);
			case "removeTool": {
				if (!action.id.startsWith("speech-"))
					throw new Error("Only speech models can be removed");
				if (this.store.jobs().some((job) => ["running", "queued"].includes(job.state)))
					throw new Error("Tools are in use by pending jobs");
				this.tools.remove(action.id);
				return;
			}
			case "setupTools": {
				for (const artifact of this.tools.artifacts) {
					if (artifact.id === "speech-ar" || this.tools.status()[artifact.id]) continue;
					this.store.event("Installing tool", artifact.id);
					await this.tools.install(artifact.id);
				}
				const fonts = join(this.store.root, "fonts");
				mkdirSync(fonts, { recursive: true });
				return;
			}
			case "saveSecret": {
				if (action.value)
					await Bun.secrets.set({
						service: "com.ardzero.cutsy",
						name: action.name,
						value: action.value,
					});
				else
					await Bun.secrets.delete({ service: "com.ardzero.cutsy", name: action.name });
				return;
			}
			default:
				throw new Error(`This operation is not yet connected: ${action.type}`);
		}
	}
}
