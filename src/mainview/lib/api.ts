import { flushEditor, resumeEditor } from "./editor-save";
import type { AppRPC } from "../../shared/rpc";
import type { Action, Snapshot } from "../../shared/model";
import type { Electroview as ElectroviewClass } from "electrobun/view";
import type { CampaignRequest, CampaignResult } from "../../shared/campaigns";
import type { CreatorRequest, CreatorResult } from "../../shared/creators";
import type { DiscoverRequest, DiscoverResult } from "../../shared/discover";
import type { ProfileRequest, ProfileResult } from "../../shared/profiles";
import type { JobRequest, JobResponse } from "../../shared/jobs";
import type { MaintenanceRequest, MaintenanceResult } from "../../shared/maintenance";
import type { AnalysisRequest, AnalysisResult } from "../../shared/analysis";
import type {
	ClipDescriptionRequest,
	ClipDescriptionResult,
} from "../../shared/clip-description";
import type { TemplateCatalog, TemplateRecord } from "../../shared/templates";

type TemplateMutation = AppRPC["bun"]["requests"]["templateMutation"]["params"];
type MediaRequest = AppRPC["bun"]["requests"]["mediaUrl"]["params"];

let handleChanged = () => {};
const createRpc = (Electroview: typeof ElectroviewClass) =>
	Electroview.defineRPC<AppRPC>({
		maxRequestTime: 600000,
		handlers: {
			requests: { flushEditor },
			messages: {
				resumeEditor,
				changed: () => handleChanged(),
				shell: (id) =>
					window.dispatchEvent(new CustomEvent("cutsy-shell", { detail: id })),
			},
		},
	});
let connection: Promise<ReturnType<typeof createRpc>> | undefined;
const rpc = () => {
	connection ??= import("electrobun/view").then(({ Electroview }) => {
		const bridge = createRpc(Electroview);
		new Electroview({ rpc: bridge });
		return bridge;
	});
	return connection;
};
// The request object is a Proxy that answers every property, including "then",
// so it must never be returned from an async function or awaited directly.

export const api = {
	dropChunk: async (chunk: AppRPC["bun"]["requests"]["dropChunk"]["params"]) =>
		(await rpc()).request.dropChunk(chunk),
	snapshot: async (): Promise<Snapshot> => (await rpc()).request.snapshot(undefined),
	action: async (action: Action): Promise<unknown> => {
		const result = await (await rpc()).request.action(action);
		if (!result.ok) throw new Error(result.error);
		return result.data;
	},
	templateCatalog: async (): Promise<TemplateCatalog> =>
		(await rpc()).request.templateCatalog(undefined),
	templateMutation: async (params: TemplateMutation): Promise<TemplateRecord | null> =>
		(await rpc()).request.templateMutation(params),
	campaign: async (params: CampaignRequest): Promise<CampaignResult> =>
		(await rpc()).request.campaign(params),
	creator: async (params: CreatorRequest): Promise<CreatorResult> =>
		(await rpc()).request.creator(params),
	discovery: async (params: DiscoverRequest): Promise<DiscoverResult> =>
		(await rpc()).request.discovery(params),
	profile: async (params: ProfileRequest): Promise<ProfileResult> =>
		(await rpc()).request.profile(params),
	jobs: async (params: JobRequest): Promise<JobResponse> =>
		(await rpc()).request.jobs(params),
	maintenance: async (params: MaintenanceRequest): Promise<MaintenanceResult> =>
		(await rpc()).request.maintenance(params),
	videoAnalysis: async (params: AnalysisRequest): Promise<AnalysisResult> =>
		(await rpc()).request.videoAnalysis(params),
	clipDescription: async (
		params: ClipDescriptionRequest,
	): Promise<ClipDescriptionResult> => (await rpc()).request.clipDescription(params),
	media: async (params: MediaRequest): Promise<string> =>
		(await rpc()).request.mediaUrl(params),
	mediaUrl: async (id: string, source = false): Promise<string> =>
		(await rpc()).request.mediaUrl({ id, source }),
	styleUrl: async (id: string): Promise<string> =>
		(await rpc()).request.mediaUrl({ id, style: true }),
	draftUrl: async (id: string): Promise<string> =>
		(await rpc()).request.mediaUrl({ id, draft: true }),
	thumbnailUrl: async (id: string): Promise<string> =>
		(await rpc()).request.mediaUrl({ id, thumbnail: true }),
	ready: async () => (await rpc()).send.ready(undefined),
	onChanged: (callback: () => void) => {
		handleChanged = callback;
		return () => {
			handleChanged = () => {};
		};
	},
};
