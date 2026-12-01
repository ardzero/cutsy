import Electrobun, {
	ApplicationMenu,
	BrowserView,
	BrowserWindow,
	PATHS,
	Utils,
} from "electrobun/main";
import { join } from "node:path";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import type { AppRPC } from "../shared/rpc";
import type { Artifact } from "./backend/tools";
import { Store } from "./backend/store";
import { Tools } from "./backend/tools";
import { AppService } from "./backend/service";
import { startAssetServer } from "./backend/assets";
import { applyVibrancy, setHasShadow, setContentMinSize } from "./window-effects";

const resources = join(PATHS.RESOURCES_FOLDER, "app");
const root =
	process.env.CUTSY_DATA ??
	join(homedir(), "Library", "Application Support", "com.ardzero.cutsy");
mkdirSync(root, { recursive: true });
const store = new Store(root);
store.recover();
const manifest = join(resources, "assets/tool-manifest.json");
const tools = new Tools(store, (await Bun.file(manifest).json()) as Artifact[]);
const service = new AppService(store, tools, {
	async pickFiles() {
		return Utils.openFileDialog({
			allowedFileTypes: "mp4,mov,mkv,webm,m4v,avi,ts",
			canChooseFiles: true,
			canChooseDirectory: false,
			allowsMultipleSelection: true,
		});
	},
	async pickFolder() {
		const paths = await Utils.openFileDialog({
			canChooseFiles: false,
			canChooseDirectory: true,
			allowsMultipleSelection: false,
		});
		return paths[0] ?? null;
	},
	openPath(path) {
		Utils.openPath(path);
	},
});
const media = startAssetServer(store);
const rpc = BrowserView.defineRPC<AppRPC>({
	maxRequestTime: 600000,
	handlers: {
		requests: {
			snapshot: () => service.snapshot(),
			action: (params) => service.action(params),
			mediaUrl: ({ id, source }) => media.url(source ? "source" : "clip", id),
		},
		messages: {
			ready: () => {
				window.show();
				if (process.env.CUTSY_SMOKE_REPORT)
					void Bun.write(
						process.env.CUTSY_SMOKE_REPORT,
						JSON.stringify({ ready: true, root, time: Date.now() }),
					);
			},
		},
	},
});
const window = new BrowserWindow({
	title: "Cutsy",
	url: "views://mainview/index.html",
	rpc,
	titleBarStyle: "hiddenInset",
	transparent: true,
	hidden: true,
	frame: { width: 1320, height: 880, x: 100, y: 80 },
});
window.setWindowButtonPosition(20, 21);
applyVibrancy(window);
setHasShadow(window, true);
setContentMinSize(window, 1000, 680);
setTimeout(() => window.show(), 3000);
ApplicationMenu.setApplicationMenu([
	{
		submenu: [
			{ label: "About Cutsy", action: "about" },
			{ label: "Quit Cutsy", role: "quit", accelerator: "CommandOrControl+Q" },
		],
	},
	{
		label: "Edit",
		submenu: [
			{ role: "undo" },
			{ role: "redo" },
			{ role: "cut" },
			{ role: "copy" },
			{ role: "paste" },
			{ role: "selectAll" },
		],
	},
]);
const worker = Bun.spawn([process.execPath, join(resources, "worker/index.js")], {
	env: { ...process.env, CUTSY_DATA: root, CUTSY_MANIFEST: manifest },
	stdout: "inherit",
	stderr: "inherit",
});
const changes = setInterval(() => rpc.send.changed(undefined), 1000);
let shuttingDown = false;
Electrobun.events.on("before-quit", (event) => {
	if (shuttingDown) return;
	event.response = { allow: false };
	shuttingDown = true;
	clearInterval(changes);
	worker.kill("SIGTERM");
	void Promise.race([worker.exited, Bun.sleep(5000)]).then(() => Utils.quit());
});
