import { readFileSync } from "node:fs";
import { recoverUpdate, type RecoveryPlan } from "./update-recovery";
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
		const child = Bun.spawn(["/usr/bin/open", "-n", app], {
			stdout: "ignore",
			stderr: "ignore",
		});
		if ((await child.exited) !== 0) throw Error("Could not restart previous app");
	},
});
