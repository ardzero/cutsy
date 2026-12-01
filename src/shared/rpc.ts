import type { RPCSchema } from "electrobun/view";
import type { Action, ActionResult, Snapshot } from "./model";
export type AppRPC = {
	bun: RPCSchema<{
		requests: {
			snapshot: { params: undefined; response: Snapshot };
			action: { params: Action; response: ActionResult };
			mediaUrl: {
				params: { id: string; source?: boolean; thumbnail?: boolean; draft?: boolean };
				response: string;
			};
		};
		messages: { ready: undefined };
	}>;
	webview: RPCSchema<{ requests: {}; messages: { changed: undefined; shell: string } }>;
};
