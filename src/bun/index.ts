import { publicResult } from "./backend/job-public";
import { NativeUpdates } from "./backend/native-updates";
import { ElectrobunUpdater } from "./backend/electrobun-updater";
import { startStorage } from "./backend/storage-migration";
import Electrobun, {
	ApplicationMenu,
	BrowserView,
	BrowserWindow,
	PATHS,
	Utils,
	Updater,
} from "electrobun/main";
import { join, dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { mkdirSync, existsSync, copyFileSync } from "node:fs";
import type { AppRPC, ExitReason } from "../shared/rpc";
import { loadManifest } from "./backend/tools";
import { Store } from "./backend/store";
import { Tools } from "./backend/tools";
import { AppService } from "./backend/service";
import { startAssetServer } from "./backend/assets";
import { startVerificationBridge } from "./verification";
import { applyVibrancy, setHasShadow, setContentMinSize } from "./window-effects";

const resources = join(PATHS.RESOURCES_FOLDER, "app");
const defaultRoot = join(
	homedir(),
	"Library",
	"Application Support",
	"com.ardzero.cutsy",
);
const choiceFile = join(dirname(defaultRoot), "cutsy-storage.json");
process.env.CUTSY_STORAGE_FILE = choiceFile;
const root = process.env.CUTSY_DATA ?? startStorage(defaultRoot, choiceFile);
mkdirSync(root, { recursive: true });
const store = new Store(root);
store.set("internal.appPid", process.pid);
for await (const font of new Bun.Glob("*.ttf").scan(join(resources, "assets/fonts"))) {
	const target = join(root, "fonts", font);
	if (!existsSync(target)) copyFileSync(join(resources, "assets/fonts", font), target);
}
store.recover();
mkdirSync(join(root, "emoji"), { recursive: true });
for await (const image of new Bun.Glob("*.png").scan(join(resources, "assets/emoji"))) {
	const target = join(root, "emoji", image);
	if (!existsSync(target)) copyFileSync(join(resources, "assets/emoji", image), target);
}
const manifest = join(resources, "assets/tool-manifest.json");
const tools = new Tools(store, await loadManifest(manifest));
const service = new AppService(store, tools, {
	async pickFiles() {
		const fixture = process.env.CUTSY_VERIFY_FILE;
		if (
			fixture &&
			process.env.CUTSY_VERIFY_UI_DIRECTORY?.startsWith(
				"/private/tmp/cutsy-ui-review/run-",
			) &&
			root.startsWith("/private/tmp/cutsy-ui-review/run-") &&
			fixture === join(root, "tmp", "fixture.mp4")
		)
			return [fixture];
		return Utils.openFileDialog({
			allowedFileTypes:
				"public.movie,mp4,mov,mkv,webm,m4v,avi,ts,flv,mpeg,mpg,wmv,m2ts,mts,3gp",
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
const media = startAssetServer(store, (id) => service.imports.path(id));
let uiReady = false;
let confirmNativeBoot: (() => Promise<void>) | undefined;
const rpc = BrowserView.defineRPC<AppRPC>({
	maxRequestTime: 600000,
	handlers: {
		requests: {
			dropChunk: (chunk) => service.imports.dropChunk(chunk),
			snapshot: () => service.snapshot(),
			campaign: (params) => service.campaign(params),
			creator: (params) => service.creator(params),
			discovery: (params) => service.discovery(params),
			profile: (params) => service.profile(params),
			jobs: (params) =>
				publicResult(service.jobs.handle(params)) as import("../shared/jobs").JobResponse,
			maintenance: (params) => service.maintenance.handle(params),
			videoAnalysis: (params) => service.videoAnalysis(params),
			clipDescription: (params) => service.clipDescription(params),
			templateCatalog: async () => ({
				...service.templates.all(),
				sample_cam: await service.styleSample.sampleCam(),
				sample_v: service.styleSample.version(),
			}),
			templateMutation: async (params) => {
				const result = await service.action(params);
				if (!result.ok) throw new Error(result.error);
				if (params.type === "templateDelete") return null;
				if (params.type === "templateDefault")
					return service.templates.get(params.id) || null;
				return result.data as import("../shared/templates").TemplateRecord;
			},
			action: (params) => service.action(params),
			mediaUrl: ({ id, source, thumbnail, draft, style }) =>
				media.url(
					style
						? "style"
						: draft
							? "draft"
							: thumbnail
								? "thumbnail"
								: source
									? "source"
									: "clip",
					id,
				),
		},
		messages: {
			ready: () => {
				uiReady = true;
				void confirmNativeBoot?.().catch(() => {});
				window.show();
				if (process.env.CUTSY_SMOKE_REPORT)
					void Bun.write(
						process.env.CUTSY_SMOKE_REPORT,
						JSON.stringify({ ready: true, root, time: Date.now(), pid: process.pid }),
					);
			},
		},
	},
});
const flushEditor = async (reason: ExitReason) => {
	if (!uiReady) return true;
	const timeout = 5000;
	return Promise.race([
		rpc.request
			.flushEditor({ reason, deadline: Date.now() + timeout })
			.catch(() => false),
		Bun.sleep(timeout).then(() => false),
	]);
};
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
const stopVerification = startVerificationBridge(window, (input) =>
	service.action(input),
);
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
		submenu: [
			{ role: "undo" },
			{ role: "redo" },
			{ role: "cut" },
			{ role: "copy" },
			{ role: "paste" },
			{ role: "selectAll" },
		],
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
			{
				label: "Home",
				action: "shell:home",
				accelerator: "CommandOrControl+1",
			},
			{
				label: "All videos",
				action: "shell:library",
				accelerator: "CommandOrControl+2",
			},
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
	window.hide();
});
Electrobun.events.on("reopen", () => {
	window.show();
	window.activate();
});

const worker = Bun.spawn([process.execPath, join(resources, "worker/index.js")], {
	env: { ...process.env, CUTSY_DATA: root, CUTSY_MANIFEST: manifest },
	stdout: "inherit",
	stderr: "inherit",
});
service.maintenance.alertRuntime.start();
service.profiles.start(store);
service.discover.start();
// The embedded release URL is build-time configuration, never an arbitrary UI URL.
let configuredReleaseURL = process.env.CUTSY_RELEASE_URL ?? "";
try {
	const version = await Bun.file(join(PATHS.RESOURCES_FOLDER, "version.json")).json();
	configuredReleaseURL ||= typeof version.baseUrl === "string" ? version.baseUrl : "";
} catch {}
if (configuredReleaseURL) {
	const nativeUpdater = new ElectrobunUpdater(
		Updater,
		configuredReleaseURL,
		resolve(PATHS.RESOURCES_FOLDER, "../.."),
		join(root, "updates"),
		join(resources, "worker/update-watchdog.js"),
	);
	try {
		await nativeUpdater.started();
		service.maintenance.updates.native = new NativeUpdates(
			store,
			nativeUpdater,
			configuredReleaseURL,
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
// Local writes and commits from the worker use different SQLite counters.
const revision = store.db.query<{ value: string }, []>(
	"SELECT total_changes() || ':' || data_version AS value FROM pragma_data_version",
);
let previousRevision = revision.get()?.value;
const changes = setInterval(() => {
	const current = revision.get()?.value;
	if (current === previousRevision) return;
	previousRevision = current;
	rpc.send.changed(undefined);
}, 1000);
let shuttingDown = false;
async function shutdown(): Promise<void> {
	if (shuttingDown) return;
	shuttingDown = true;
	clearInterval(changes);
	service.imports.discardDrops();
	service.maintenance.alertRuntime.stop();
	service.profiles.stop();
	service.discover.stop();
	service.maintenance.updates.native?.stop();
	stopVerification();
	worker.kill("SIGTERM");
	await Promise.race([worker.exited, Bun.sleep(5000)]);
	Utils.quit();
}
let checkingQuit = false;
const requestQuit = async () => {
	if (checkingQuit) return;
	checkingQuit = true;
	try {
		const saved = await flushEditor("quit");
		if (!saved) {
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
		// Electrobun has requested approval for its native apply/relaunch transaction.
		// The durable claim barrier keeps the worker idle until this approved shutdown.
		shuttingDown = true;
		clearInterval(changes);
		service.imports.discardDrops();
		service.maintenance.alertRuntime.stop();
		service.profiles.stop();
		service.discover.stop();
		service.maintenance.updates.native?.stop();
		stopVerification();
		worker.kill("SIGTERM");
		return;
	}
	event.response = { allow: false };
	void requestQuit();
});
process.on("SIGTERM", () => void shutdown());

process.on("exit", () => {
	service.maintenance.alertRuntime.stop();
	service.profiles.stop();
	service.discover.stop();
});
