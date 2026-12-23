import type { TemplateCatalog } from "./templates";
import type { RPCSchema } from "electrobun/view";
import type { Action, ActionResult, Snapshot } from "./model";
export type ExitReason = "quit" | "update";
export type AppRPC = {
	bun: RPCSchema<{
		requests: {
			clipDescription: {
				params: import("./clip-description").ClipDescriptionRequest;
				response: import("./clip-description").ClipDescriptionResult;
			};
			campaign: {
				params: import("./campaigns").CampaignRequest;
				response: import("./campaigns").CampaignResult;
			};
			creator: {
				params: import("./creators").CreatorRequest;
				response: import("./creators").CreatorResult;
			};
			discovery: {
				params: import("./discover").DiscoverRequest;
				response: import("./discover").DiscoverResult;
			};
			profile: {
				params: import("./profiles").ProfileRequest;
				response: import("./profiles").ProfileResult;
			};
			jobs: {
				params: import("./jobs").JobRequest;
				response: import("./jobs").JobResponse;
			};
			maintenance: {
				params: import("./maintenance").MaintenanceRequest;
				response: import("./maintenance").MaintenanceResult;
			};
			dropChunk: {
				params: import("./model").DropChunk;
				response: import("./model").StagedFile | null;
			};
			snapshot: { params: undefined; response: Snapshot };
			templateCatalog: { params: undefined; response: TemplateCatalog };
			action: { params: Action; response: ActionResult };
			mediaUrl: {
				params: {
					id: string;
					source?: boolean;
					thumbnail?: boolean;
					style?: boolean;
				};
				response: string;
			};
		};
		/* windowControl drives the custom title bar buttons on Windows and Linux, where the native bar is hidden. */
		messages: {
			ready: undefined;
			windowControl: "minimize" | "toggleMaximize" | "close";
		};
	}>;
	webview: RPCSchema<{
		requests: {
			flushEditor: {
				params: { reason: ExitReason; deadline: number };
				response: boolean;
			};
		};
		messages: { changed: undefined; shell: string; resumeEditor: ExitReason };
	}>;
};
