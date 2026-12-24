import Electrobun, {
	ApplicationMenu,
	BrowserView,
	BrowserWindow,
	PATHS,
	Updater,
	Utils,
} from "electrobun/main";
import { join, resolve } from "node:path";
import type { AppRPC, ExitReason } from "../shared/rpc";
import { startRuntime } from "./backend/service";
import {
	ChannelSwitch,
	ElectrobunUpdater,
	NativeUpdates,
	openAfterExit,
} from "./backend/updates";
import { releaseChannelOf } from "../shared/release";
import {
	allowTransparentWebView,
	canUseAcrylic,
	createBackdrop,
	setContentMinSize,
	setHasShadow,
	type Backdrop,
} from "./window-effects";

const isMac = process.platform === "darwin";
const resources = join(PATHS.RESOURCES_FOLDER, "app");
const { root, store, service, handlers, worker, watchChanges, stopServices } =
	await startRuntime({
		assetsDir: join(resources, "assets"),
		workerEntry: join(resources, "worker/index.js"),
		recordPid: true,
		native: {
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
		},
	});

let uiReady = false;
let confirmNativeBoot: (() => Promise<void>) | undefined;
const rpc = BrowserView.defineRPC<AppRPC>({
	maxRequestTime: 600000,
	handlers: {
		requests: handlers,
		messages: {
			ready: () => {
				uiReady = true;
				void confirmNativeBoot?.().catch(() => {});
				window.show();
			},
			windowControl: (control) => {
				if (control === "minimize") return window.minimize();
				if (control === "close") return window.close();
				if (window.isMaximized()) window.unmaximize();
				else window.maximize();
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

const BUNDLED_UI = "views://mainview/index.html";
const VITE_UI = "http://localhost:5173/";
/* `hutch run dev:hmr` sets CUTSY_HMR. The page gets full RPC access, so only a dev
   build may load it from Vite. */
const resolveUiUrl = async () => {
	if (process.env.CUTSY_HMR !== "1") return BUNDLED_UI;
	if ((await Updater.localInfo.channel()) !== "dev") return BUNDLED_UI;
	for (let attempt = 0; attempt < 20; attempt++) {
		const isReady = await fetch(VITE_UI, { signal: AbortSignal.timeout(1000) }).then(
			(response) => response.ok,
			() => false,
		);
		if (isReady) return VITE_UI;
		await Bun.sleep(250);
	}
	console.warn(`Vite is not running at ${VITE_UI}. Using the bundled UI without HMR.`);
	return BUNDLED_UI;
};

// WebView2 needs a clear default background, and the backdrop only shows through a window
// Electrobun creates as `transparent`.
const acrylic = canUseAcrylic();
if (acrylic) allowTransparentWebView();

const window = new BrowserWindow({
	title: "Cutsy",
	url: await resolveUiUrl(),
	rpc,
	// hiddenInset keeps inset traffic lights on macOS and drops the system title bar elsewhere,
	// where the renderer draws its own window controls.
	titleBarStyle: "hiddenInset",
	...(isMac || acrylic ? { transparent: true } : {}),
	hidden: true,
	frame: { width: 1320, height: 880, x: 100, y: 80 },
});
if (isMac) {
	window.setWindowButtonPosition(10, 11);
	setHasShadow(window, true);
}
const setBackdrop = createBackdrop(window);
let backdrop: Backdrop | undefined;
/* Follows the Appearance settings; touches the native window only when the mode changes. */
const syncBackdrop = () => {
	const next = store.get("reduceTransparency", false)
		? "off"
		: store.get("alwaysTransparent", false)
			? "always"
			: "focused";
	if (next !== backdrop) setBackdrop((backdrop = next));
};
syncBackdrop();
setContentMinSize(window, 1000, 680);
setTimeout(() => window.show(), 3000);

// Windows and Linux show this as a menu bar under the title, so only macOS gets it.
// The renderer handles the same Ctrl shortcuts there.
if (isMac)
	ApplicationMenu.setApplicationMenu([
		{
			label: "Cutsy",
			submenu: [
				{ label: "About Cutsy", action: "shell:settings" },
				{
					label: "Settings…",
					action: "shell:settings",
					accelerator: "CommandOrControl+,",
				},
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
				{
					label: "All videos",
					action: "shell:library",
					accelerator: "CommandOrControl+2",
				},
				{
					label: "Streamers",
					action: "shell:discover",
					accelerator: "CommandOrControl+3",
				},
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

const localInfo = await Updater.getLocalInfo();
service.maintenance.updates.channel = releaseChannelOf(localInfo.channel);
let releaseURL = process.env.CUTSY_RELEASE_URL ?? "";
try {
	const v = await Bun.file(join(PATHS.RESOURCES_FOLDER, "version.json")).json();
	releaseURL ||= typeof v.baseUrl === "string" ? v.baseUrl : "";
} catch {}
if (releaseURL) {
	const nativeUpdater = new ElectrobunUpdater(
		Updater,
		releaseURL,
		// The app itself: Cutsy.app on macOS, the folder holding bin and Resources elsewhere.
		resolve(PATHS.RESOURCES_FOLDER, isMac ? "../.." : ".."),
		join(root, "updates"),
		join(resources, "worker/update-watchdog.js"),
	);
	try {
		await nativeUpdater.started();
		const native = new NativeUpdates(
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
		if (isMac)
			native.switcher = (channel) =>
				new ChannelSwitch(nativeUpdater, channel, localInfo.identifier, (app) => {
					openAfterExit(app);
					void shutdown();
				});
		service.maintenance.updates.native = native;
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

watchChanges(() => {
	syncBackdrop();
	rpc.send.changed(undefined);
});

let shuttingDown = false;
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
