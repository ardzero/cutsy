import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { optionsSchema } from "../../src/shared/model";
import { Tools, loadManifest } from "../../src/bun/backend/tools";
import { Store } from "../../src/bun/backend/store";

// Each invocation owns its data, command queue, report server and native PIDs.
mkdirSync("/private/tmp/cutsy-ui-review", { recursive: true });
const directory = mkdtempSync("/private/tmp/cutsy-ui-review/run-");
const root = `${directory}/data`;
const readyPath = `${directory}/ready.json`;
const store = new Store(root);
store.set("setupDone", true);
store.set("paused", true);
const fixtureFile = `${root}/tmp/fixture.mp4`;

{
	const tools = new Tools(
		store,
		await loadManifest(resolve("assets/tool-manifest.json")),
	);
	await tools.install("ffmpeg");
	const generated = Bun.spawn([
		tools.path("ffmpeg"),
		"-y",
		"-v",
		"error",
		"-f",
		"lavfi",
		"-i",
		"testsrc2=s=640x360:r=30:d=24",
		"-f",
		"lavfi",
		"-i",
		"sine=frequency=440:duration=24",
		"-c:v",
		"libx264",
		"-preset",
		"ultrafast",
		"-c:a",
		"aac",
		fixtureFile,
	]);
	if ((await generated.exited) !== 0) throw new Error("Fixture generation failed");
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
store.close();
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
const launch = Bun.spawn(
	["/usr/bin/open", "-n", "-W", "-a", resolve("build/stable-macos-arm64/Cutsy.app")],
	{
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
	},
);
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

	const database = new Store(root);
	const assert = (value: unknown, message: string) => {
		if (!value) throw new Error(message);
	};
	const action = async (input: unknown) => {
		const response = (await evaluate("", input)) as {
			ok: boolean;
			data?: unknown;
			error?: string;
		};
		if (!response.ok) throw new Error(response.error || "Action failed");
		return response.data;
	};
	const wait = async (check: () => boolean, label: string, ms = 120000) => {
		const until = Date.now() + ms;
		while (Date.now() < until) {
			if (check()) return;
			await Bun.sleep(50);
		}
		throw new Error(`Timed out: ${label}`);
	};
	const seed = (id: string) => {
		const parent = database.job(id)!;
		database.patchJob(id, {
			checkpoint: {
				source: fixtureFile,
				duration: 24,
				width: 640,
				height: 360,
				doneBlocks: 1,
				transcribed: true,
			},
		});
		const words = Array.from({ length: 24 }, (_, i) => ({
			w: "fixture",
			s: i,
			e: i + 0.5,
		}));
		database.set(`internal.transcript.${id}`, words);
		for (let index = 0; index < 2; index++)
			database.saveClip({
				id: crypto.randomUUID(),
				jobId: id,
				start: index * 12,
				end: index * 12 + 11,
				hook: "",
				title: `Fixture ${index}`,
				description: "",
				hashtags: [],
				highlight_words: [],
				reason: "fixture",
				category: "other",
				score: 70,
				words,
				style: { ...parent.options.style, captions: false },
				state: "queued",
				error: null,
				revision: 1,
				renderedRevision: 0,
				file: null,
			});
	};
	try {
		const options = optionsSchema.parse({ captions: false, maxClips: 2 });
		const first = (
			(await action({ type: "importFiles", options })) as Array<{ id: string }>
		)[0]!.id;
		seed(first);
		await action({ type: "saveSettings", settings: { paused: false } });
		await wait(
			() => database.clips(first).some((clip) => clip.state === "running"),
			"first render begins",
		);
		await action({ type: "cancelJob", id: first });
		await wait(() => database.job(first)?.stage === "Cancelled", "cancel settles");
		assert(
			database.clips(first).some((clip) => clip.state === "dropped"),
			"cancel did not drop unfinished clips",
		);
		reports.cancelled = {
			job: first,
			states: database.clips(first).map((clip) => clip.state),
		};
		await action({ type: "retryJob", id: first });
		await wait(() => database.job(first)?.state === "succeeded", "resume completes");
		assert(
			database.clips(first).every((clip) => clip.state === "succeeded"),
			"resume did not finish clips",
		);
		reports.resumed = {
			states: database.clips(first).map((clip) => clip.state),
			doneBlocks: database.job(first)!.checkpoint.doneBlocks,
		};
		await action({ type: "saveSettings", settings: { paused: true } });
		const second = (
			(await action({ type: "importFiles", options })) as Array<{ id: string }>
		)[0]!.id;
		seed(second);
		await action({ type: "saveSettings", settings: { paused: false } });
		await wait(
			() => database.clips(second).some((clip) => clip.state === "running"),
			"second video renders",
		);
		const editing = database.clips(first)[0]!;
		const edited = await action({
			type: "saveClip",
			id: editing.id,
			render: true,
			changes: {
				start: editing.start,
				end: editing.end,
				hook: editing.hook,
				title: "Edited during another render",
				description: editing.description,
				hashtags: editing.hashtags,
				words: editing.words,
				style: editing.style,
			},
		});
		reports.edited = { during: database.job(second)?.state, result: edited };
		await wait(
			() => database.clip(editing.id)?.renderedRevision === 2,
			"quick remake completes",
		);
		await wait(
			() => database.job(second)?.state === "succeeded",
			"second video completes",
		);
		reports.lanes = {
			editedRevision: database.clip(editing.id)!.renderedRevision,
			second: database.job(second)!.state,
		};
		await action({ type: "deleteJob", id: first });
		await action({ type: "deleteJob", id: second });
		assert(
			!database.job(first) && !database.job(second),
			"delete retained database jobs",
		);
		assert(
			!existsSync(`${root}/jobs/${first}`) && !existsSync(`${root}/jobs/${second}`),
			"delete retained owned directories",
		);
		assert(existsSync(fixtureFile), "delete removed external fixture");
		reports.deleted = { ownedDirectoriesRemoved: true, externalSourceRetained: true };
	} finally {
		database.close();
	}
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
	await Bun.write(
		`${directory}/report.json`,
		JSON.stringify(
			{ reports, stopped: hosts.map((host) => host.pid), survivors },
			null,
			2,
		),
	);
	console.log(directory);
}
if (survivors.length)
	throw new Error(`Marked native processes survived: ${survivors.join(", ")}`);
