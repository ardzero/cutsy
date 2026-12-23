import { flushEditor, resumeEditor } from "./editor-save";
import type { AppRPC } from "../../shared/rpc";
import type { Action, Snapshot } from "../../shared/model";
import type { Electroview as ElectroviewClass } from "electrobun/view";
import type { CampaignRequest, CampaignResultMap } from "../../shared/campaigns";
import type { CreatorRequest, CreatorResultMap } from "../../shared/creators";
import type { DiscoverRequest, DiscoverResultMap } from "../../shared/discover";
import type { ProfileRequest, ProfileResultMap } from "../../shared/profiles";
import type { JobRequest, JobResponse } from "../../shared/jobs";
import type { MaintenanceRequest, MaintenanceResultMap } from "../../shared/maintenance";
import type {
	ClipDescriptionRequest,
	ClipDescriptionResult,
} from "../../shared/clip-description";
import type { TemplateCatalog } from "../../shared/templates";

type BunRequests = AppRPC["bun"]["requests"];

let handleChanged = () => {};
const inElectrobun = () =>
	typeof window !== "undefined" &&
	("__electrobun" in window || "__electrobunWebviewId" in window);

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

// In Vite browser dev (`bun run dev`), route RPC calls through scripts/dev-server.ts.
const useDevBridge = () => import.meta.env.DEV && !inElectrobun();
let devEvents: EventSource | undefined;

const call = async <K extends keyof BunRequests>(
	method: K,
	params: BunRequests[K]["params"],
): Promise<BunRequests[K]["response"]> => {
	if (useDevBridge()) {
		const response = await fetch(`/__cutsy/${String(method)}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(params ?? null),
		});
		const body = (await response.json()) as
			| { ok: true; data: unknown }
			| { ok: false; error: string };
		if (!body.ok) throw new Error(body.error);
		return body.data as BunRequests[K]["response"];
	}
	const request = (await rpc()).request as unknown as Record<
		string,
		(input: unknown) => Promise<unknown>
	>;
	return (await request[String(method)]!(params)) as BunRequests[K]["response"];
};

export const api = {
	dropChunk: (chunk: BunRequests["dropChunk"]["params"]) => call("dropChunk", chunk),
	snapshot: (): Promise<Snapshot> => call("snapshot", undefined),
	action: async (action: Action): Promise<unknown> => {
		const result = await call("action", action);
		if (!result.ok) throw new Error(result.error);
		return result.data;
	},
	templateCatalog: (): Promise<TemplateCatalog> => call("templateCatalog", undefined),
	campaign: <T extends CampaignRequest>(
		params: T,
	): Promise<CampaignResultMap[T["action"]]> =>
		call("campaign", params) as Promise<CampaignResultMap[T["action"]]>,
	creator: <T extends CreatorRequest>(
		params: T,
	): Promise<CreatorResultMap[T["action"]]> =>
		call("creator", params) as Promise<CreatorResultMap[T["action"]]>,
	discovery: <T extends DiscoverRequest>(
		params: T,
	): Promise<DiscoverResultMap[T["action"]]> =>
		call("discovery", params) as Promise<DiscoverResultMap[T["action"]]>,
	profile: <T extends ProfileRequest>(
		params: T,
	): Promise<ProfileResultMap[T["action"]]> =>
		call("profile", params) as Promise<ProfileResultMap[T["action"]]>,
	jobs: (params: JobRequest): Promise<JobResponse> => call("jobs", params),
	maintenance: <T extends MaintenanceRequest>(
		params: T,
	): Promise<MaintenanceResultMap[T["type"]]> =>
		call("maintenance", params) as Promise<MaintenanceResultMap[T["type"]]>,
	clipDescription: (params: ClipDescriptionRequest): Promise<ClipDescriptionResult> =>
		call("clipDescription", params),
	mediaUrl: (id: string, source = false): Promise<string> =>
		call("mediaUrl", { id, source }),
	styleUrl: (id: string): Promise<string> => call("mediaUrl", { id, style: true }),
	thumbnailUrl: (id: string): Promise<string> =>
		call("mediaUrl", { id, thumbnail: true }),
	ready: async () => {
		if (useDevBridge()) {
			if (!devEvents && typeof EventSource !== "undefined") {
				devEvents = new EventSource("/__cutsy/events");
				devEvents.onmessage = () => handleChanged();
			}
			return;
		}
		(await rpc()).send.ready(undefined);
	},
	windowControl: async (control: "minimize" | "toggleMaximize" | "close") => {
		if (!useDevBridge()) (await rpc()).send.windowControl(control);
	},
	onChanged: (callback: () => void) => {
		handleChanged = callback;
		return () => {
			handleChanged = () => {};
		};
	},
};
