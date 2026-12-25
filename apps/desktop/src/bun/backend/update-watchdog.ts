import { readFileSync } from "node:fs";
import { join } from "node:path";
import { recoverUpdate, type RecoveryPlan } from "./updates";
const path = process.argv[2];
if (!path) throw Error("Update watchdog requires a recovery journal");
const plan = JSON.parse(readFileSync(path, "utf8")) as RecoveryPlan;
await recoverUpdate(plan, {
	now: Date.now,
	wait: () => Bun.sleep(1000),
	async stop(pid) {
		try {
			process.kill(pid, "SIGTERM");
		} catch {}
		await Bun.sleep(5000);
	},
	async launch(app) {
		const cmd =
			process.platform === "darwin"
				? ["/usr/bin/open", "-n", app]
				: [join(app, "bin", process.platform === "win32" ? "launcher.exe" : "launcher")];
		const child = Bun.spawn(cmd, {
			stdout: "ignore",
			stderr: "ignore",
			detached: process.platform === "win32",
		});
		if (process.platform !== "win32" && (await child.exited) !== 0)
			throw Error("Could not restart previous app");
	},
});
