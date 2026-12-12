import type { TemplateCatalog, TemplateRecord } from "./templates";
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
			videoAnalysis: {
				params: import("./analysis").AnalysisRequest;
				response: import("./analysis").AnalysisResult;
			};
			templateCatalog: { params: undefined; response: TemplateCatalog };
			templateMutation: {
				params: Extract<
					Action,
					{
						type:
							| "templateAdd"
							| "templateEdit"
							| "templateDuplicate"
							| "templateDelete"
							| "templateDefault";
					}
				>;
				response: TemplateRecord | null;
			};
			action: { params: Action; response: ActionResult };
			mediaUrl: {
				params: {
					id: string;
					source?: boolean;
					thumbnail?: boolean;
					draft?: boolean;
					style?: boolean;
				};
				response: string;
			};
		};
		messages: { ready: undefined };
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
