import Electrobun, {
	ApplicationMenu,
	BrowserView,
	BrowserWindow,
	PATHS,
	Updater,
	Utils,
} from "electrobun/main";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { JobResponse } from "../shared/jobs";
import type { AppRPC, ExitReason } from "../shared/rpc";
import { startAssetServer } from "./backend/assets";
import { publicResult } from "./backend/jobs";
import { AppService } from "./backend/service";
import { defaultDataRoot, startStorage } from "./backend/storage";
import { Store } from "./backend/store";
import { Tools, loadManifest } from "./backend/tools";
import { ElectrobunUpdater, NativeUpdates } from "./backend/updates";
import { applyVibrancy, setContentMinSize, setHasShadow } from "./window-effects";

const isMac = process.platform === "darwin";
const resources = join(PATHS.RESOURCES_FOLDER, "app");
const defaultRoot = defaultDataRoot();
const choiceFile = join(dirname(defaultRoot), "cutsy-storage.json");
process.env.CUTSY_STORAGE_FILE = choiceFile;
const root = process.env.CUTSY_DATA ?? startStorage(defaultRoot, choiceFile);
mkdirSync(root, { recursive: true });
const store = new Store(root);
store.set("internal.appPid", process.pid);
store.recover();

for (const [sub, glob] of [
	["fonts", "*.ttf"],
	["emoji", "*.png"],
] as const) {
	mkdirSync(join(root, sub), { recursive: true });
	for await (const file of new Bun.Glob(glob).scan(join(resources, "assets", sub))) {
		const target = join(root, sub, file);
		if (!existsSync(target)) copyFileSync(join(resources, "assets", sub, file), target);
	}
}

const manifest = join(resources, "assets/tool-manifest.json");
const tools = new Tools(store, await loadManifest(manifest));
const service = new AppService(store, tools, {
	pickFiles: () =>
		Utils.openFileDialog({
			allowedFileTypes:
				"public.movie,mp4,mov,mkv,webm,m4v,avi,ts,flv,mpeg,mpg,wmv,m2ts,mts,3gp",
			canChooseFiles: true,
			canChooseDirectory: false,
			allowsMultipleSelection: true,
		}),
	pickFolder: async () =>
		(
			await Utils.openFileDialog({
				canChooseFiles: false,
				canChooseDirectory: true,
				allowsMultipleSelection: false,
			})
		)[0] ?? null,
	openPath: (path) => Utils.openPath(path),
});

const media = startAssetServer(store);
let uiReady = false;
let confirmNativeBoot: (() => Promise<void>) | undefined;
const rpc = BrowserView.defineRPC<AppRPC>({
	maxRequestTime: 600000,
	handlers: {
		requests: {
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
		},
		messages: {
			ready: () => {
				uiReady = true;
				void confirmNativeBoot?.().catch(() => {});
				window.show();
			},
		},
	},
});

const flushEditor = async (reason: ExitReason) =>
	!uiReady ||
	Promise.race([
		rpc.request.flushEditor({ reason, deadline: Date.now() + 5000 }).catch(() => false),
		Bun.sleep(5000).then(() => false),
	]);

const window = new BrowserWindow({
	title: "Cutsy",
	url: "views://mainview/index.html",
	rpc,
	...(isMac ? { titleBarStyle: "hiddenInset" as const, transparent: true } : {}),
	hidden: true,
	frame: { width: 1320, height: 880, x: 100, y: 80 },
});
if (isMac) {
	window.setWindowButtonPosition(20, 21);
	applyVibrancy(window);
	setHasShadow(window, true);
}
setContentMinSize(window, 1000, 680);
setTimeout(() => window.show(), 3000);

ApplicationMenu.setApplicationMenu([
	{
		label: "Cutsy",
		submenu: [
			{ label: "About Cutsy", action: "shell:settings" },
			{ label: "Settings…", action: "shell:settings", accelerator: "CommandOrControl+," },
			{ type: "separator" },
			{ label: "Quit Cutsy", role: "quit", accelerator: "CommandOrControl+Q" },
		],
	},
	{
		label: "File",
		submenu: [
			{
				label: "Import Video…",
				action: "shell:import",
				accelerator: "CommandOrControl+I",
			},
			{ label: "Close Window", role: "close", accelerator: "CommandOrControl+W" },
		],
	},
	{
		label: "Edit",
		submenu: (["undo", "redo", "cut", "copy", "paste", "selectAll"] as const).map(
			(role) => ({
				role,
			}),
		),
	},
	{
		label: "View",
		submenu: [
			{
				label: "Toggle Sidebar",
				action: "shell:sidebar",
				accelerator: "CommandOrControl+B",
			},
			{
				label: "Command Palette",
				action: "shell:commands",
				accelerator: "CommandOrControl+P",
			},
			{ label: "Home", action: "shell:home", accelerator: "CommandOrControl+1" },
			{ label: "All videos", action: "shell:library", accelerator: "CommandOrControl+2" },
			{ label: "Streamers", action: "shell:discover", accelerator: "CommandOrControl+3" },
		],
	},
]);
ApplicationMenu.on("application-menu-clicked", (event) => {
	const { action } = (event as { data: { action: string } }).data;
	if (action.startsWith("shell:")) rpc.send.shell(action.slice(6));
});
window.on("will-close", (event) => {
	if (shuttingDown) return;
	(event as { response?: { allow: boolean } }).response = { allow: false };
	if (isMac) window.hide();
	else void requestQuit();
});
if (!isMac) {
	window.on("close", () => {
		if (!shuttingDown) void shutdown();
	});
}
Electrobun.events.on("reopen", () => {
	window.show();
	window.activate();
});

const worker = Bun.spawn([process.execPath, join(resources, "worker/index.js")], {
	env: { ...process.env, CUTSY_DATA: root, CUTSY_MANIFEST: manifest },
	stdout: "inherit",
	stderr: "inherit",
	windowsHide: true,
});
service.maintenance.alertRuntime.start();
service.profiles.start(store);
service.discover.start();

let releaseURL = process.env.CUTSY_RELEASE_URL ?? "";
try {
	const v = await Bun.file(join(PATHS.RESOURCES_FOLDER, "version.json")).json();
	releaseURL ||= typeof v.baseUrl === "string" ? v.baseUrl : "";
} catch {}
if (releaseURL) {
	const nativeUpdater = new ElectrobunUpdater(
		Updater,
		releaseURL,
		resolve(PATHS.RESOURCES_FOLDER, "../.."),
		join(root, "updates"),
		join(resources, "worker/update-watchdog.js"),
	);
	try {
		await nativeUpdater.started();
		service.maintenance.updates.native = new NativeUpdates(
			store,
			nativeUpdater,
			releaseURL,
			() => !store.hasActiveWork(),
			async () => {
				if (!(await flushEditor("update"))) throw Error("Editor save was not confirmed.");
			},
			() => {
				if (!shuttingDown && uiReady) rpc.send.resumeEditor("update");
			},
		);
		confirmNativeBoot = async () => {
			if (worker.exitCode !== null) throw Error("The worker did not start");
			await nativeUpdater.bootReady();
			service.maintenance.updates.native?.start();
		};
		if (uiReady) await confirmNativeBoot();
	} catch {
		store.event(
			"Updates unavailable",
			"The native release configuration could not be verified.",
		);
	}
}

const revision = store.db.query<{ value: string }, []>(
	"SELECT total_changes() || ':' || data_version AS value FROM pragma_data_version",
);
let prevRev = revision.get()?.value;
const changes = setInterval(() => {
	const cur = revision.get()?.value;
	if (cur === prevRev) return;
	prevRev = cur;
	rpc.send.changed(undefined);
}, 1000);

let shuttingDown = false;
const stopServices = () => {
	clearInterval(changes);
	service.imports.discardDrops();
	service.maintenance.alertRuntime.stop();
	service.profiles.stop();
	service.discover.stop();
	service.maintenance.updates.native?.stop();
};
const shutdown = async () => {
	if (shuttingDown) return;
	shuttingDown = true;
	stopServices();
	worker.kill("SIGTERM");
	await Promise.race([worker.exited, Bun.sleep(5000)]);
	Utils.quit();
};
let checkingQuit = false;
const requestQuit = async () => {
	if (checkingQuit) return;
	checkingQuit = true;
	try {
		if (!(await flushEditor("quit"))) {
			window.show();
			window.activate();
			const { response } = await Utils.showMessageBox({
				type: "warning",
				title: "Quit Cutsy?",
				message: "Cutsy couldn't confirm that your edits were saved.",
				detail: "Quitting now could lose recent changes.",
				buttons: ["Keep editing", "Quit anyway"],
				defaultId: 0,
				cancelId: 0,
			});
			if (response !== 1) return;
		}
		await shutdown();
	} finally {
		if (!shuttingDown && uiReady) rpc.send.resumeEditor("quit");
		checkingQuit = false;
	}
};

Electrobun.events.on("before-quit", (event) => {
	if (shuttingDown) return;
	if (store.get("internal.updateApplying", false) && !store.hasActiveWork(false)) {
		shuttingDown = true;
		stopServices();
		worker.kill("SIGTERM");
		return;
	}
	event.response = { allow: false };
	void requestQuit();
});
process.on("SIGTERM", () => void shutdown());
process.on("exit", stopServices);
