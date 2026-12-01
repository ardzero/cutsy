import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { atomicJSON } from "./storage-migration";
export interface RecoveryPlan {
	app: string;
	backup: string;
	failed: string;
	hash: string;
	deadline: number;
	receipt: string;
	runtime: string;
	script: string;
	pid?: number;
}
export const recoverUpdate = async (
	plan: RecoveryPlan,
	ops: {
		now(): number;
		wait(): Promise<void>;
		stop(pid: number): Promise<void>;
		launch(app: string): Promise<void>;
	},
) => {
	while (ops.now() < plan.deadline) {
		try {
			const receipt = JSON.parse(readFileSync(plan.receipt, "utf8")) as {
				hash: string;
				healthy: boolean;
				cancelled?: boolean;
				pid?: number;
			};
			if (receipt.hash === plan.hash && receipt.cancelled) return "cancelled" as const;
			if (receipt.hash === plan.hash && receipt.healthy) return "healthy" as const;
			if (receipt.hash === plan.hash && receipt.pid) plan.pid = receipt.pid;
		} catch {}
		await ops.wait();
	}
	if (!existsSync(plan.backup)) throw new Error("The previous app backup is unavailable");
	if (plan.pid) await ops.stop(plan.pid);
	restoreBundle(plan);
	await ops.launch(plan.app);
	return "rolledBack" as const;
};
export const prepareRecovery = (
	app: string,
	folder: string,
	hash: string,
	script: string,
	runtime: string,
) => {
	mkdirSync(folder, { recursive: true });
	const backup = join(folder, "previous.app");
	if (existsSync(backup))
		throw new Error("An earlier update backup still needs reconciliation");
	const staged = join(folder, "backup.tmp");
	rmSync(staged, { recursive: true, force: true });
	cpSync(app, staged, {
		recursive: true,
		errorOnExist: true,
		force: false,
		dereference: false,
	});
	renameSync(staged, backup);
	const standalone = join(folder, "update-runtime");
	cpSync(runtime, standalone);
	const bundled = join(folder, "watchdog.js");
	cpSync(script, bundled);
	const plan: RecoveryPlan = {
		app,
		backup,
		failed: join(folder, "failed.app"),
		hash,
		deadline: Date.now() + 120000,
		receipt: join(folder, "receipt.json"),
		runtime: standalone,
		script: bundled,
	};
	rmSync(plan.receipt, { force: true });
	atomicJSON(join(folder, "recovery.json"), plan);
	return plan;
};
export const readRecovery = (folder: string): RecoveryPlan | undefined => {
	try {
		return JSON.parse(readFileSync(join(folder, "recovery.json"), "utf8"));
	} catch {
		return undefined;
	}
};
export const confirmRecovery = (folder: string, hash: string) => {
	const plan = readRecovery(folder);
	if (!plan || plan.hash !== hash) return;
	atomicJSON(plan.receipt, { hash, healthy: true, pid: process.pid });
	// Keep the previous app until the watchdog has observed the healthy receipt.
	// The next prepare can retire it after reading this durable confirmation.
};
export const retireConfirmedRecovery = (folder: string) => {
	const plan = readRecovery(folder);
	if (!plan) return;
	try {
		const receipt = JSON.parse(readFileSync(plan.receipt, "utf8"));
		if (receipt.hash !== plan.hash || !receipt.healthy) return;
		rmSync(plan.backup, { recursive: true, force: true });
		rmSync(plan.failed, { recursive: true, force: true });
		rmSync(join(folder, "recovery.json"), { force: true });
	} catch {}
};
export const receiptStarted = (folder: string, hash: string) => {
	const plan = readRecovery(folder);
	if (plan?.hash === hash)
		atomicJSON(plan.receipt, { hash, healthy: false, pid: process.pid });
};
const restoreBundle = (plan: RecoveryPlan) => {
	const staging = join(dirname(plan.app), ".cutsy-rollback-staging.app");
	const displaced = join(dirname(plan.app), ".cutsy-rollback-displaced.app");
	if (!existsSync(plan.backup)) throw Error("The previous app backup is unavailable");
	rmSync(staging, { recursive: true, force: true });
	cpSync(plan.backup, staging, { recursive: true, errorOnExist: true, force: false });
	if (existsSync(plan.app)) {
		if (existsSync(displaced)) rmSync(displaced, { recursive: true, force: true });
		renameSync(plan.app, displaced);
	}
	try {
		renameSync(staging, plan.app);
	} catch (error) {
		if (!existsSync(plan.app) && existsSync(displaced)) renameSync(displaced, plan.app);
		throw error;
	}
	if (existsSync(displaced)) {
		if (!existsSync(plan.failed)) renameSync(displaced, plan.failed);
		else rmSync(displaced, { recursive: true, force: true });
	}
};
export const restorePrevious = (folder: string) => {
	const plan = readRecovery(folder);
	if (!plan || !existsSync(plan.backup)) return;
	restoreBundle(plan);
};
