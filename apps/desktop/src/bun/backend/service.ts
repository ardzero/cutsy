import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { campaignRequestSchema, type CampaignResult } from "../../shared/campaigns";
import type { ClipDescriptionRequest } from "../../shared/clip-description";
import { creatorRequestSchema, type CreatorResult } from "../../shared/creators";
import { discoverRequestSchema, type DiscoverResult } from "../../shared/discover";
import type { JobResponse } from "../../shared/jobs";
import {
	SIDEBAR_WIDTH,
	actionSchema,
	type Action,
	type ActionResult,
	type Snapshot,
} from "../../shared/model";
import { profileRequestSchema, type ProfileResult } from "../../shared/profiles";
import type { AppRPC } from "../../shared/rpc";
import { AIClient } from "./ai";
import { Artwork } from "./artwork";
import { startAssetServer } from "./assets";
import { describeClip } from "./brain/captions";
import { Campaigns } from "./campaigns";
import { CreatorRoutes, Creators } from "./creators";
import { Discover } from "./discover";
import { ImportDrafts } from "./imports";
import {
	Jobs,
	deleteJobFiles,
	friendly,
	publicClip,
	publicJob,
	publicResult,
} from "./jobs";
import { Maintenance } from "./maintenance";
import { Media, validateSourceUrl } from "./media";
import { ProfileMetadata, Profiles } from "./profiles";
import { ProviderRequests } from "./provider-http";
import { defaultDataRoot, startStorage } from "./storage";
import { Store } from "./store";
import { StyleSample } from "./style-sample";
import { Templates } from "./templates";
import { Tools, loadManifest } from "./tools";
import { isActive, isBusy } from "./util";

export interface NativeServices {
	pickFiles(): Promise<string[]>;
	pickFolder(): Promise<string | null>;
	openPath(path: string): void;
}

const ALLOWED_SETTINGS = new Set(
	"theme setupDone notifications keepAwake reduceTransparency alwaysTransparent translucency skipStatic sidebarCollapsed sidebarWidth paused publicUrl googleClientId instagramClientId tiktokClientId dayLimit gapMinutes autoUpdate language".split(
		" ",
	),
);

export class AppService {
	readonly requests = new ProviderRequests();
	readonly creatorRoutes: CreatorRoutes;
	readonly creators: Creators;
	readonly profiles: Profiles;
	readonly discover: Discover;
	readonly campaigns: Campaigns;
	readonly jobs: Jobs;
	readonly maintenance: Maintenance;
	readonly ai: AIClient;
	readonly templates: Templates;
	readonly styleSample: StyleSample;
	readonly media: Media;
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
		this.ai = new AIClient(store);
		this.maintenance = new Maintenance(store, native, fetch, this.ai);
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
		this.media = new Media(tools);
		this.imports = new ImportDrafts(
			store,
			native.pickFiles.bind(native),
			this.media.preview.bind(this.media),
		);
	}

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

	clipDescription(raw: ClipDescriptionRequest) {
		return describeClip(this.ai, raw, new AbortController().signal);
	}

	async snapshot(): Promise<Snapshot> {
		const jobs = this.store.jobs();
		const waiting = jobs
			.filter((j) => j.state === "queued" && ["file", "url"].includes(j.kind))
			.sort((a, b) => a.createdAt - b.createdAt);
		const positions = new Map(waiting.map((j, i) => [j.id, i]));
		const held = this.store.get("internal.loadBusy", false);
		return {
			queueEpoch: this.store.queueEpoch(),
			jobs: jobs.map((j) => publicJob(j, positions.get(j.id), held)),
			clips: this.store
				.clips()
				.filter((c) => c.state !== "dropped")
				.map(publicClip),
			settings: this.store.settings(),
			tools: this.tools.status(),
			installs: Object.fromEntries(this.tools.installs),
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

	async action(input: Action): Promise<ActionResult> {
		try {
			const parsed = actionSchema.parse(input);
			if (
				(input.type === "importBatch" || input.type === "importUrl") &&
				parsed.type === input.type
			)
				parsed.options = this.jobs.options(input.options);
			return { ok: true, data: publicResult(await this.perform(parsed)) };
		} catch (error) {
			return { ok: false, error: friendly(error) };
		}
	}

	private async perform(action: ReturnType<typeof actionSchema.parse>): Promise<unknown> {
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
			case "exportClips":
			case "exportClip": {
				const ids = action.type === "exportClip" ? [action.id] : [...new Set(action.ids)];
				const clips = ids.map((id) => this.requireClip(id));
				if (clips.some((c) => !c.file || !existsSync(c.file)))
					throw Error("Render all selected clips first");
				const folder = await this.native.pickFolder();
				if (!folder) return;
				const targets = clips.map((c) => {
					if (action.type === "exportClip") {
						const safeName =
							c.title.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 100) || "Cutsy clip";
						return join(folder, `${safeName}-${c.id.slice(0, 8)}.mp4`);
					}
					return join(folder, `Cutsy-${c.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.mp4`);
				});
				if (targets.some(existsSync))
					throw Error("An export already exists. Choose another folder.");
				clips.forEach((c, i) => copyFileSync(c.file!, targets[i]!));
				return action.type === "exportClip" ? targets[0] : targets;
			}
			case "templateSampleVideos":
				return this.styleSample.videos();
			case "templateSample":
				return this.styleSample.sample();
			case "templateSamplePick":
				return this.styleSample.pick(action.jobId);
			case "templateAdd":
				return this.templates.add(action.name, action.look, action.default);
			case "templateEdit":
				return this.templates.edit(action.id, action);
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
			case "importUrl":
				await this.ai.requireReady();
				return this.store.createJob(
					validateSourceUrl(action.url),
					"url",
					action.options,
					action.url,
				);
			case "cancelJob": {
				const cancelling = this.requireJob(action.id);
				if (!isActive(cancelling)) return;
				for (const clip of this.store.clips(
					cancelling.kind === "render" ? undefined : cancelling.id,
				)) {
					if (cancelling.kind === "render" && clip.id !== cancelling.checkpoint.clipId)
						continue;
					if (isActive(clip))
						this.store.saveClip({ ...clip, state: "dropped", error: null });
				}
				this.store.patchJob(action.id, {
					state: "cancelled",
					stage: cancelling.state === "running" ? "Stopping" : "Cancelled",
					error: null,
				});
				return;
			}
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
				if (isBusy(job)) throw new Error("Cancel the job before removing it");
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
				if (
					this.store.isRendering(clip.id) ||
					clip.state === "running" ||
					isActive(this.requireJob(clip.jobId))
				)
					throw new Error("Cancel the render before removing this clip");
				this.store.db.query("DELETE FROM clips WHERE id=?").run(clip.id);
				return;
			}
			case "startLive": {
				const creator = action.creatorId
					? this.store.entity(action.creatorId)
					: undefined;
				const url = validateSourceUrl(action.url ?? String(creator?.data.channel ?? ""));
				const recording = this.store
					.jobs()
					.some((j) => j.kind === "live" && j.source === url && isActive(j));
				if (recording) throw Error("This channel is already recording");
				return this.store.createJob(
					url,
					"live",
					this.jobs.options({ ...action.options, creatorId: action.creatorId }),
					creator?.name ?? "Live recording",
				);
			}
			case "resumeLive": {
				const job = this.requireJob(action.id);
				if (job.kind !== "live" || isActive(job))
					throw Error("Recording cannot be resumed");
				this.store.patchJob(job.id, {
					state: "queued",
					error: null,
					stage: "Resuming recording",
					checkpoint: { ...job.checkpoint, resumeLive: true },
				});
				return this.store.job(job.id);
			}
			case "stopLive":
			case "clipLast": {
				const job = this.requireJob(action.id);
				if (job.kind !== "live" || !isActive(job)) throw Error("Recording is not active");
				if (action.type === "stopLive" && job.options.creatorId)
					this.store.patchEntity(job.options.creatorId, { skip_stream: true });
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
			case "saveSettings": {
				for (const [key, value] of Object.entries(action.settings)) {
					if (!ALLOWED_SETTINGS.has(key)) throw new Error(`Unknown setting: ${key}`);
					if (
						[
							"skipStatic",
							"keepAwake",
							"reduceTransparency",
							"alwaysTransparent",
						].includes(key) &&
						typeof value !== "boolean"
					)
						throw new Error(`${key} must be a boolean`);
					if (
						key === "translucency" &&
						(typeof value !== "number" || value < 0 || value > 100)
					)
						throw new Error("translucency must be a number from 0 to 100");
					if (
						key === "sidebarWidth" &&
						(typeof value !== "number" ||
							value < SIDEBAR_WIDTH.min ||
							value > SIDEBAR_WIDTH.max)
					)
						throw new Error(
							`sidebarWidth must be a number from ${SIDEBAR_WIDTH.min} to ${SIDEBAR_WIDTH.max}`,
						);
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
			case "installSpeech":
				return this.tools.installTracked(action.id);
			case "removeTool":
				if (!action.id.startsWith("speech-"))
					throw new Error("Only speech models can be removed");
				if (this.store.jobs().some(isActive))
					throw new Error("Tools are in use by pending jobs");
				this.tools.remove(action.id);
				return;
			case "setupTools": {
				// Keep going past a failure so every tool shows its own result and cause.
				let failed = 0;
				for (const artifact of this.tools.artifacts) {
					if (artifact.id === "speech-ar" || this.tools.status()[artifact.id]) continue;
					this.store.event("Installing tool", artifact.id);
					await this.tools.installTracked(artifact.id).catch(() => failed++);
				}
				mkdirSync(join(this.store.root, "fonts"), { recursive: true });
				if (failed)
					throw new Error(
						`${failed === 1 ? "A tool" : `${failed} tools`} failed to install. The cause is shown under each one.`,
					);
				return;
			}
		}
	}
}

type BunRequests = AppRPC["bun"]["requests"];
export type RPCHandlers = {
	[K in keyof BunRequests]: (
		params: BunRequests[K]["params"],
	) => Promise<BunRequests[K]["response"]> | BunRequests[K]["response"];
};

/** Shared runtime bootstrap for both the desktop main process and the Vite dev bridge. */
export const startRuntime = async (opts: {
	assetsDir: string;
	workerEntry: string;
	native: NativeServices;
	recordPid?: boolean;
}) => {
	const defaultRoot = defaultDataRoot();
	const choiceFile = join(dirname(defaultRoot), "cutsy-storage.json");
	process.env.CUTSY_STORAGE_FILE = choiceFile;
	const root = process.env.CUTSY_DATA ?? startStorage(defaultRoot, choiceFile);
	mkdirSync(root, { recursive: true });
	const store = new Store(root);
	if (opts.recordPid) store.set("internal.appPid", process.pid);
	store.recover();

	for (const [sub, glob] of [
		["fonts", "*.ttf"],
		["emoji", "*.png"],
	] as const) {
		mkdirSync(join(root, sub), { recursive: true });
		const assetDir = join(opts.assetsDir, sub);
		if (!existsSync(assetDir)) continue;
		for await (const file of new Bun.Glob(glob).scan(assetDir)) {
			const target = join(root, sub, file);
			if (!existsSync(target)) copyFileSync(join(assetDir, file), target);
		}
	}

	const manifest = join(opts.assetsDir, "tool-manifest.json");
	const tools = new Tools(store, await loadManifest(manifest));
	const service = new AppService(store, tools, opts.native);
	const media = startAssetServer(store);
	const handlers: RPCHandlers = {
		dropChunk: (c) => service.imports.dropChunk(c),
		snapshot: () => service.snapshot(),
		campaign: (p) => service.campaign(p),
		creator: (p) => service.creator(p),
		discovery: (p) => service.discovery(p),
		profile: (p) => service.profile(p),
		jobs: (p) => publicResult(service.jobs.handle(p)) as JobResponse,
		maintenance: (p) => service.maintenance.handle(p),
		clipDescription: (p) => service.clipDescription(p),
		templateCatalog: async () => ({
			...service.templates.all(),
			sample_cam: await service.styleSample.sampleCam(),
			sample_v: service.styleSample.version(),
		}),
		action: (p) => service.action(p),
		mediaUrl: ({ id, source, thumbnail, style }) =>
			media.url(
				style ? "style" : thumbnail ? "thumbnail" : source ? "source" : "clip",
				id,
			),
	};

	const worker = Bun.spawn([process.execPath, opts.workerEntry], {
		env: { ...process.env, CUTSY_DATA: root, CUTSY_MANIFEST: manifest },
		stdout: "inherit",
		stderr: "inherit",
		windowsHide: true,
	});
	service.maintenance.alertRuntime.start();
	service.profiles.start(store);
	service.discover.start();

	let changes: ReturnType<typeof setInterval> | undefined;
	const watchChanges = (notify: () => void) => {
		const revision = store.db.query<{ value: string }, []>(
			"SELECT total_changes() || ':' || data_version AS value FROM pragma_data_version",
		);
		let prev = revision.get()?.value;
		changes = setInterval(() => {
			const cur = revision.get()?.value;
			if (cur === prev) return;
			prev = cur;
			notify();
		}, 1000);
	};

	const stopServices = () => {
		clearInterval(changes);
		service.imports.discardDrops();
		service.maintenance.alertRuntime.stop();
		service.profiles.stop();
		service.discover.stop();
		service.maintenance.updates.native?.stop();
	};

	return { root, store, service, media, handlers, worker, watchChanges, stopServices };
};
