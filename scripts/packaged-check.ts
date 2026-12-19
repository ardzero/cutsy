import { setupLive, checkLive } from "../tests/packaged/live";
import { seedCreatorFixture } from "./packaged-creator-fixture";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { optionsSchema } from "../src/shared/model";
import { Tools, loadManifest } from "../src/bun/backend/tools";
import { Store } from "../src/bun/backend/store";

const arguments_ = process.argv.slice(2);
if (arguments_.includes("--dev") && arguments_.includes("--stable"))
	throw Error("Choose --dev or --stable");
const stable = arguments_.includes("--stable");
const scenarioPath = arguments_.find(
	(argument) => argument !== "--dev" && argument !== "--stable",
);
const appPath = stable
	? "build/stable-macos-arm64/Cutsy.app"
	: "build/dev-macos-arm64/Cutsy-dev.app";

// Each invocation owns its data, command queue, report server and native PIDs.
mkdirSync("/private/tmp/cutsy-ui-review", { recursive: true });
const directory = mkdtempSync("/private/tmp/cutsy-ui-review/run-");
const root = `${directory}/data`;
const readyPath = `${directory}/ready.json`;
const store = new Store(root);
store.set("setupDone", true);
store.set("paused", true);
const fixtureFile = `${root}/tmp/fixture.mp4`;
await Bun.write(fixtureFile, "Synthetic attachment fixture, not playable media");
if (scenarioPath !== "--live")
	store.createJob(fixtureFile, "file", optionsSchema.parse({}), "Lifecycle fixture");
{
	const tools = new Tools(
		store,
		await loadManifest(resolve("assets/tool-manifest.json")),
	);
	await tools.install("ffmpeg");
}

if (process.env.CUTSY_LAYOUT_FIXTURES === "1") {
	const tools = new Tools(
		store,
		await loadManifest(resolve("assets/tool-manifest.json")),
	);
	await tools.install("face-detector");
	for (const name of ["camera", "speakers", "static"]) {
		const source = `/private/tmp/cutsy-layout-analysis/${name}.mp4`;
		if (!existsSync(source)) throw new Error("Run verify-layout-analysis.ts first");
		const job = store.createJob(
			source,
			"file",
			optionsSchema.parse({}),
			`Analysis ${name}`,
		);
		store.saveJob({ ...job, id: `analysis-${name}`, checkpoint: { source } });
	}
}
if (process.env.CUTSY_CREATOR_FIXTURE === "1") {
	await seedCreatorFixture(
		store,
		new Tools(store, await loadManifest(resolve("assets/tool-manifest.json"))),
	);
}
store.close();
const liveFixture = scenarioPath === "--live" ? await setupLive(root) : null;
const reports: Record<string, unknown> = {};
const waiting = new Map<string, (value: { error?: string }) => void>();
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const headers = {
			"Access-Control-Allow-Origin": "*",
			"Access-Control-Allow-Headers": "Content-Type",
		};
		if (request.method === "OPTIONS") return new Response(null, { headers });
		const report = (await request.json()) as { id: string; result: { error?: string } };
		waiting.get(report.id)?.(report.result);
		return new Response("ok", { headers });
	},
});
if (!stable) {
	const build = Bun.spawn(["hutch", "electrobun", "build", "--env=dev"], {
		stdout: Bun.file(`${directory}/dev-build.log`),
		stderr: "inherit",
	});
	if ((await build.exited) !== 0) throw Error("Dev bundle build failed");
}
const launch = Bun.spawn(["/usr/bin/open", "-n", "-W", "-a", resolve(appPath)], {
	env: {
		...process.env,
		CUTSY_DATA: root,
		CUTSY_VERIFY_FILE: fixtureFile,
		CUTSY_SMOKE_REPORT: readyPath,
		CUTSY_VERIFY_UI_DIRECTORY: directory,
		CUTSY_VERIFY_REPORT_URL: `http://127.0.0.1:${server.port}/report`,
	},
	stdout: Bun.file(`${directory}/launch.log`),
	stderr: Bun.file(`${directory}/error.log`),
});
const inspect = async (pid: number) => {
	const result = Bun.spawn(["ps", "eww", "-p", String(pid), "-o", "lstart=,command="], {
		stdout: "pipe",
		stderr: "pipe",
	});
	return (await new Response(result.stdout).text()).trim();
};
const owned = (info: string) =>
	info.includes(`CUTSY_DATA=${root}`) &&
	info.includes(`CUTSY_VERIFY_UI_DIRECTORY=${directory}`);
const evaluate = async (js: string, backend?: unknown) => {
	const id = crypto.randomUUID();
	const result = new Promise<{ error?: string }>((resolve, reject) => {
		waiting.set(id, resolve);
		setTimeout(() => reject(new Error(`Command ${id} timed out`)), 600000).unref();
	});
	await Bun.write(
		`${directory}/command.tmp`,
		JSON.stringify({ id, width: 1320, height: 880, js, backend }),
	);
	renameSync(`${directory}/command.tmp`, `${directory}/command.json`);
	try {
		const value = await result;
		reports[id] = value;
		if (value.error) throw new Error(value.error);
		return value;
	} finally {
		waiting.delete(id);
	}
};
let pid: number | undefined;
let identity = "";
const survivors: number[] = [];
try {
	for (let attempt = 0; attempt < 200 && !existsSync(readyPath); attempt++)
		await Bun.sleep(100);
	if (!existsSync(readyPath)) throw new Error("Packaged app did not report readiness");
	pid = JSON.parse(readFileSync(readyPath, "utf8")).pid;
	if (!pid) throw new Error("Ready report has no PID");
	identity = await inspect(pid);
	if (!owned(identity)) throw new Error("Ready PID does not carry this run's markers");
	await Bun.write(`${directory}/process.json`, JSON.stringify({ pid, identity }));
	if (process.env.CUTSY_CREATOR_FIXTURE === "1") {
		const checking = new Store(root);
		try {
			const deadline = Date.now() + 120000;
			while (checking.clip("creator-fixture")?.state !== "succeeded") {
				const clip = checking.clip("creator-fixture");
				if (clip?.state === "failed" || Date.now() > deadline)
					throw Error(`Fixture render: ${clip?.error || clip?.state}`);
				await Bun.sleep(250);
			}
			const clip = checking.clip("creator-fixture")!;
			if (!clip.hashtags.includes("LocalSponsor") || !clip.file)
				throw Error("Fixture clip lost campaign settings");
			reports.creatorFixture = clip;
		} finally {
			checking.close();
		}
	}
	if (liveFixture) reports.live = await checkLive(root, directory, liveFixture, evaluate);
	const scenario =
		!liveFixture && scenarioPath
			? await Bun.file(scenarioPath).text()
			: "return {title:document.querySelector('h1')?.textContent, subtitle:document.querySelector('#subtitle')?.textContent};";
	if (!liveFixture && scenarioPath?.endsWith(".json")) {
		for (const action of JSON.parse(scenario)) {
			const response = (await evaluate("", action)) as { ok?: boolean; error?: string };
			if (response.ok === false) throw new Error(response.error);
		}
	} else if (!liveFixture) await evaluate(scenario);
} finally {
	// Capture all marked native hosts before graceful shutdown reparents them.
	const listing = Bun.spawn(["ps", "-axo", "pid="], { stdout: "pipe" });
	const candidates = (await new Response(listing.stdout).text())
		.trim()
		.split(/\s+/)
		.map(Number);
	const hosts: { pid: number; identity: string }[] = [];
	for (const candidate of candidates) {
		const info = await inspect(candidate);
		if (owned(info)) hosts.push({ pid: candidate, identity: info });
	}
	try {
		const windows = Bun.spawn(
			[
				"swift",
				resolve("scripts/verification-windows.swift"),
				...hosts.map((host) => String(host.pid)),
			],
			{ stdout: "pipe", stderr: "pipe" },
		);
		const windowId = (await new Response(windows.stdout).text()).trim().split("\n")[0];
		if ((await windows.exited) !== 0 || !windowId) {
			reports.captureError = "Error: No owned window found for screenshot";
		} else {
			const capture = Bun.spawn([
				"/usr/sbin/screencapture",
				"-x",
				"-l",
				windowId,
				`${directory}/screen.png`,
			]);
			if ((await capture.exited) !== 0) reports.captureError = "Error: Screenshot failed";
		}
	} catch (error) {
		reports.captureError = String(error);
	}
	if (pid && identity === (await inspect(pid)) && owned(identity))
		process.kill(pid, "SIGTERM");
	for (
		let attempt = 0;
		attempt < 70 &&
		hosts.some((host) => {
			try {
				process.kill(host.pid, 0);
				return true;
			} catch {
				return false;
			}
		});
		attempt++
	)
		await Bun.sleep(100);
	for (const host of hosts) {
		if (host.identity !== (await inspect(host.pid))) continue;
		process.kill(host.pid, "SIGTERM");
	}
	await Bun.sleep(1000);
	for (const host of hosts)
		if (host.identity === (await inspect(host.pid))) survivors.push(host.pid);
	launch.kill("SIGTERM");
	await launch.exited;
	server.stop(true);
	await liveFixture?.close();
	await Bun.write(
		`${directory}/report.json`,
		JSON.stringify(
			{
				mode: stable ? "stable" : "dev",
				appPath: resolve(appPath),
				reports,
				stopped: hosts.map((host) => host.pid),
				survivors,
			},
			null,
			2,
		),
	);
	console.log(directory);
}
if (survivors.length)
	throw new Error(`Marked native processes survived: ${survivors.join(", ")}`);
