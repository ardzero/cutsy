import { Store } from "../src/bun/backend/store";
import { optionsSchema } from "../src/shared/model";
import { join, resolve } from "node:path";

// Explicit opt-in. Never print credentials, provider response bodies or prompts.
if (process.env.CUTSY_VERIFY_LIVE_AI !== "gemini") {
	console.log("Skipped live Gemini: opt in with CUTSY_VERIFY_LIVE_AI=gemini");
	process.exit(0);
}
const root = process.env.CUTSY_VERIFY_ROOT ?? "/private/tmp/cutsy-production-check";
if (!root.startsWith("/private/tmp/cutsy-"))
	throw new Error("Use an isolated verification workspace");
const keyFile = join(process.env.HOME!, ".config/cutsy-test/gemini-key");
if (!(await Bun.file(keyFile).exists())) {
	console.log("Skipped live Gemini: key file missing");
	process.exit(0);
}
const keychain = { service: "com.ardzero.cutsy.ai", name: "gemini" };
if (await Bun.secrets.get(keychain))
	throw new Error("Existing Gemini Keychain item will not be overwritten");
const store = new Store(root);
if (store.jobs().some((j) => j.state === "running" || j.state === "queued"))
	throw new Error("Verification workspace has unfinished jobs");
const previous = store.get("ai", {});
if (
	process.env.CUTSY_VERIFY_VARIED_SOURCE &&
	!process.env.CUTSY_VERIFY_VARIED_SOURCE.startsWith(root + "/")
)
	throw new Error("Use an openly licensed fixture inside the isolated workspace");
let installed = false;
let app: ReturnType<typeof Bun.spawn> | undefined;
let key = "";
let jobId = "";
const started = Date.now();
try {
	key = (await Bun.file(keyFile).text()).trim();
	await Bun.secrets.set({ ...keychain, value: key });
	installed = true;
	store.set("ai", { provider: "gemini", models: ["gemini-3.1-flash-lite"], baseUrl: "" });
	store.set("setupDone", true);
	const resumeId = process.env.CUTSY_VERIFY_RESUME_JOB;
	let job;
	if (resumeId) {
		job = store.job(resumeId);
		if (!job || !job.source.startsWith(root + "/"))
			throw new Error("Only synthetic workspace jobs can resume");
		for (const clip of store.clips(job.id))
			store.saveClip({ ...clip, state: "queued", revision: clip.revision + 1 });
		store.patchJob(job.id, { state: "queued", error: null });
	} else {
		job = store.createJob(
			process.env.CUTSY_VERIFY_VARIED_SOURCE ?? join(root, "synthetic-speech.mp4"),
			"file",
			optionsSchema.parse({
				minLength: process.env.CUTSY_VERIFY_VARIED_SOURCE ? 20 : 5,
				maxLength: process.env.CUTSY_VERIFY_VARIED_SOURCE ? 45 : 12,
				maxClips: 1,
				force: false,
				captionLanguage: "es",
			}),
			"Openly licensed repeated speech verification",
		);
	}

	jobId = job.id;
	app = Bun.spawn(
		[resolve("build/stable-macos-arm64/Cutsy.app/Contents/MacOS/launcher")],
		{
			env: {
				...process.env,
				CUTSY_DATA: root,
				CUTSY_SMOKE_REPORT: join(root, "live-app-ready.json"),
			},
			stdout: "ignore",
			stderr: "ignore",
		},
	);
	let finished = false;
	for (let attempt = 0; attempt < 600; attempt++) {
		const current = store.job(job.id)!;
		if (["succeeded", "failed", "cancelled"].includes(current.state)) {
			const clips = store.clips(job.id);
			const report = {
				date: new Date().toISOString(),
				model: "gemini-3.1-flash-lite",
				jobId: job.id,
				state: current.state,
				error: current.error?.replaceAll(key, "[redacted]"),
				usage: store.usages().filter((u) => u.time >= started),
				clips: clips.map((c) => ({
					id: c.id,
					state: c.state,
					heard: c.heard,
					start: c.start,
					end: c.end,
					words: c.words,
					file: c.file,
				})),
				wordTiming:
					"Local ASR and phrase alignment only; dedicated AI word timing is not implemented",
			};
			await Bun.write(
				join(root, "live-gemini-report.json"),
				JSON.stringify(report, null, 2),
			);
			console.log(
				JSON.stringify({
					state: report.state,
					clips: clips.length,
					usageCalls: report.usage.length,
					report: join(root, "live-gemini-report.json"),
				}),
			);
			finished = true;
			break;
		}
		await Bun.sleep(500);
	}
	if (!finished) throw new Error("Live packaged verification timed out");
} finally {
	if (jobId && store.job(jobId)?.state === "running")
		store.patchJob(jobId, { state: "cancelled" });
	if (app) {
		const readyFile = Bun.file(join(root, "live-app-ready.json"));
		if (await readyFile.exists()) {
			const ready = (await readyFile.json()) as {
				pid?: number;
				root: string;
				time: number;
			};
			if (ready.root === root && ready.time >= started && Number.isInteger(ready.pid)) {
				const command = Bun.spawnSync([
					"ps",
					"-p",
					String(ready.pid),
					"-o",
					"command=",
				]).stdout.toString();
				if (
					command.includes(resolve("build/stable-macos-arm64/Cutsy.app")) &&
					command.includes("Resources/main.js")
				)
					try {
						process.kill(ready.pid!, "SIGTERM");
					} catch {}
			}
		}
		await Bun.sleep(1000);
		app.kill("SIGTERM");
		await app.exited;
	}
	store.set("ai", previous);
	if (installed && (await Bun.secrets.get(keychain)) === key)
		await Bun.secrets.delete(keychain);
	key = "";
	store.close();
}
