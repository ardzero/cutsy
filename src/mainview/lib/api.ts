import type { AppRPC } from "../../shared/rpc";
import type { Action, Snapshot } from "../../shared/model";
import type { Electroview as ElectroviewClass } from "electrobun/view";
let changed = () => {};
function createRpc(Electroview: typeof ElectroviewClass) {
	return Electroview.defineRPC<AppRPC>({
		maxRequestTime: 600000,
		handlers: {
			messages: {
				changed: () => changed(),
				shell: (id) =>
					window.dispatchEvent(new CustomEvent("cutsy-shell", { detail: id })),
			},
		},
	});
}
let connection: Promise<ReturnType<typeof createRpc>> | undefined;
function rpc() {
	connection ??= import("electrobun/view").then(({ Electroview }) => {
		const bridge = createRpc(Electroview);
		new Electroview({ rpc: bridge });
		return bridge;
	});
	return connection;
}
export const api = {
	async templateCatalog() {
		return (await rpc()).request.templateCatalog(undefined);
	},
	async styleUrl(id: string) {
		return (await rpc()).request.mediaUrl({ id, style: true });
	},
	async snapshot(): Promise<Snapshot> {
		return (await rpc()).request.snapshot(undefined);
	},
	async action(action: Action): Promise<unknown> {
		const result = await (await rpc()).request.action(action);
		if (!result.ok) throw new Error(result.error);
		return result.data;
	},
	async mediaUrl(id: string, source = false): Promise<string> {
		return (await rpc()).request.mediaUrl({ id, source });
	},
	async draftUrl(id: string): Promise<string> {
		return (await rpc()).request.mediaUrl({ id, draft: true });
	},
	async thumbnailUrl(id: string): Promise<string> {
		return (await rpc()).request.mediaUrl({ id, thumbnail: true });
	},
	async ready() {
		(await rpc()).send.ready(undefined);
	},
	onChanged(callback: () => void) {
		changed = callback;
		return () => {
			changed = () => {};
		};
	},
};
