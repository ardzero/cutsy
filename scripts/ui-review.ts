// Dev-build UI review harness. Launches the dev app with an isolated CUTSY_DATA,
// drives it through the verification bridge and captures window screenshots.
// Usage: bun scripts/ui-review.ts <scenario.ts> <output-name>
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import type { Action } from "../src/shared/model";

const root = "/private/tmp/cutsy-ui-review";
const scenarioPath = process.argv[2];
const outputName = process.argv[3] ?? "review";
if (!scenarioPath) throw new Error("Pass a scenario module path");
mkdirSync(root, { recursive: true });
const runDirectory = mkdtempSync(join(root, "run-"));
const outputDirectory = join(root, outputName);
mkdirSync(outputDirectory, { recursive: true });
const dataDirectory = join(runDirectory, "data");
mkdirSync(dataDirectory, { recursive: true });

type Pending = { resolve: (value: unknown) => void };
const waiting = new Map<string, Pending>();
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		if (request.method === "OPTIONS")
			return new Response(null, {
				headers: {
					"Access-Control-Allow-Origin": "*",
					"Access-Control-Allow-Headers": "Content-Type",
				},
			});
		const body = (await request.json()) as { id: string; result: unknown };
		waiting.get(body.id)?.resolve(body.result);
		waiting.delete(body.id);
		return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
	},
});

const send = async (command: Record<string, unknown>, timeout = 30000) => {
	const id = crypto.randomUUID();
	const result = new Promise<unknown>((resolvePromise, reject) => {
		waiting.set(id, { resolve: resolvePromise });
		setTimeout(() => {
			if (waiting.delete(id)) reject(new Error("App did not answer"));
		}, timeout).unref();
	});
	writeFileSync(
		join(runDirectory, "command.json.tmp"),
		JSON.stringify({ id, ...command }),
	);
	renameSync(join(runDirectory, "command.json.tmp"), join(runDirectory, "command.json"));
	const value = await result;
	if (value && typeof value === "object" && "error" in value)
		throw new Error(String((value as { error: unknown }).error));
	return value;
};

type Scenario = {
	default: (review: Review) => Promise<void>;
	// Optional: write fixture data into the isolated data directory before launch.
	seed?: (dataDirectory: string) => Promise<void> | void;
};
const scenario = (await import(resolve(scenarioPath))) as Scenario;
await scenario.seed?.(dataDirectory);

const smokeReport = join(runDirectory, "ready.json");
// Network is blocked except loopback, so a review never reaches a real service.
const offline =
	'(version 1)(allow default)(deny network-outbound (remote ip "*:*"))(allow network-outbound (remote ip "localhost:*"))';
const app = spawn("sandbox-exec", ["-p", offline, "hutch", "run", "start"], {
	cwd: resolve(import.meta.dir, ".."),
	env: {
		...process.env,
		CUTSY_DATA: dataDirectory,
		CUTSY_VERIFY_UI_DIRECTORY: runDirectory,
		CUTSY_VERIFY_REPORT_URL: `http://127.0.0.1:${server.port}/report`,
		CUTSY_SMOKE_REPORT: smokeReport,
	},
	stdio: ["ignore", "pipe", "pipe"],
	detached: true,
});
const log = Bun.file(join(runDirectory, "app.log")).writer();
app.stdout?.on("data", (chunk) => log.write(chunk));
app.stderr?.on("data", (chunk) => log.write(chunk));

let appExited = false;
app.on("exit", () => {
	appExited = true;
});
const waitFor = async (check: () => Promise<boolean> | boolean, timeout: number) => {
	const started = Date.now();
	while (Date.now() - started < timeout) {
		if (appExited) throw new Error("The app exited before it was ready, see app.log");
		if (await check()) return;
		await Bun.sleep(300);
	}
	throw new Error("Timed out waiting for the app");
};

const readAppPid = async () =>
	((await Bun.file(smokeReport).json()) as { pid: number }).pid;

const windowId = async () => {
	const pid = await readAppPid();
	const output = Bun.spawnSync([
		"swift",
		resolve(import.meta.dir, "verification-windows.swift"),
		String(pid),
	]);
	const id = output.stdout.toString().trim().split("\n")[0];
	if (!id) throw new Error("Cutsy window is not visible");
	return id;
};

export type Review = {
	evaluate: (js: string, size?: [number, number]) => Promise<unknown>;
	backend: (action: Action) => Promise<unknown>;
	capture: (name: string) => Promise<void>;
	theme: (theme: "light" | "dark", translucency?: number) => Promise<void>;
	wait: (ms: number) => Promise<void>;
	refresh: () => Promise<void>;
	report: Record<string, unknown>;
	dataDirectory: string;
};

const review: Review = {
	evaluate: (js, size) => send({ js, width: size?.[0], height: size?.[1] }),
	backend: (action) => send({ js: "", backend: action }, 120000),
	capture: async (name) => {
		await Bun.sleep(350);
		const id = await windowId();
		Bun.spawnSync([
			"/usr/sbin/screencapture",
			"-x",
			"-o",
			"-l",
			id,
			join(outputDirectory, `${name}.png`),
		]);
	},
	theme: async (theme, translucency = 50) => {
		await review.backend({ type: "saveSettings", settings: { theme, translucency } });
		await review.refresh();
	},
	wait: (ms) => Bun.sleep(ms),
	refresh: async () => {
		await review.evaluate("window.dispatchEvent(new Event('focus'));return true");
		await Bun.sleep(600);
	},
	report: {},
	dataDirectory,
};

let failed: unknown;
try {
	await waitFor(() => Bun.file(smokeReport).exists(), 300000);
	await Bun.sleep(1500);
	await scenario.default(review);
} catch (error) {
	failed = error;
	console.error(error);
} finally {
	writeFileSync(
		join(outputDirectory, "report.json"),
		JSON.stringify({ ...review.report, error: failed ? String(failed) : null }, null, 2),
	);
	try {
		process.kill(-app.pid!, "SIGTERM");
	} catch {}
	try {
		process.kill(await readAppPid(), "SIGTERM");
	} catch {}
	await Bun.sleep(1500);
	server.stop(true);
	log.end();
	if (failed)
		await Bun.write(
			join(outputDirectory, "app.log"),
			Bun.file(join(runDirectory, "app.log")),
		);
	rmSync(runDirectory, { recursive: true, force: true });
	console.log(`Screenshots in ${outputDirectory}`);
	process.exit(failed ? 1 : 0);
}
