import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { atomicJSON } from "./storage-migration";
import {
	prepareRecovery,
	readRecovery,
	confirmRecovery,
	retireConfirmedRecovery,
	restorePrevious,
	receiptStarted,
} from "./update-recovery";
import type { NativeRelease, NativeUpdater } from "./native-updates";
export interface ElectrobunUpdateAPI {
	getLocalInfo(): Promise<{
		hash: string;
		baseUrl: string;
		updateAuthority?: "direct" | "external" | "none";
	}>;
	checkForUpdate(): Promise<{
		hash: string;
		version: string;
		updateAvailable: boolean;
		error: string;
	}>;
	downloadUpdate(): Promise<void>;
	updateInfo(): { hash: string; updateReady: boolean; error: string };
	applyUpdate(): Promise<void>;
}
export class ElectrobunUpdater implements NativeUpdater {
	private bootHash = "";
	constructor(
		readonly api: ElectrobunUpdateAPI,
		readonly releaseURL: string,
		readonly app: string,
		readonly folder: string,
		readonly script: string,
		readonly runtime = process.execPath,
		readonly supervise = (executable: string, args: string[]) => {
			const child = spawn(executable, args, { detached: true, stdio: "ignore" });
			child.unref();
		},
	) {}
	private async local() {
		const local = await this.api.getLocalInfo();
		if (
			local.baseUrl.replace(/\/$/, "") !== this.releaseURL.replace(/\/$/, "") ||
			(local.updateAuthority && local.updateAuthority !== "direct")
		)
			throw Error(
				"The native release configuration does not match the configured update URL.",
			);
		return local;
	}
	async started() {
		const local = await this.local();
		receiptStarted(this.folder, local.hash);
	}
	async bootReady() {
		const local = await this.local();
		this.bootHash = local.hash;
		receiptStarted(this.folder, local.hash);
		confirmRecovery(this.folder, local.hash);
	}
	async check() {
		await this.local();
		const info = await this.api.checkForUpdate();
		if (info.error) throw Error(info.error);
		return info.updateAvailable ? { hash: info.hash, version: info.version } : null;
	}
	async download(release: NativeRelease) {
		await this.local();
		await this.api.downloadUpdate();
		if (this.api.updateInfo().hash !== release.hash)
			throw Error("The release changed during download.");
	}
	async verify(release: NativeRelease) {
		// Electrobun core verifies and stages its artifact before setting updateReady.
		// Never treat a partial download, changed target or error as verified.
		const info = this.api.updateInfo();
		return Boolean(
			release.hash && info.hash === release.hash && info.updateReady && !info.error,
		);
	}
	async backup(release: NativeRelease) {
		retireConfirmedRecovery(this.folder);
		const old = readRecovery(this.folder);
		if (old) {
			try {
				const receipt = JSON.parse(readFileSync(old.receipt, "utf8"));
				if (receipt.cancelled) {
					rmSync(old.backup, { recursive: true, force: true });
					rmSync(old.failed, { recursive: true, force: true });
					rmSync(join(this.folder, "recovery.json"), { force: true });
				}
			} catch {}
		}
		prepareRecovery(this.app, this.folder, release.hash, this.script, this.runtime);
	}
	async install(release: NativeRelease) {
		if (!(await this.verify(release)))
			throw Error("The prepared update is no longer valid.");
		const plan = readRecovery(this.folder);
		if (!plan || plan.hash !== release.hash || !existsSync(plan.backup))
			throw Error("The rollback backup is unavailable.");
		plan.deadline = Date.now() + 120000;
		atomicJSON(join(this.folder, "recovery.json"), plan);
		this.supervise(plan.runtime, [plan.script, join(this.folder, "recovery.json")]);
		await this.api.applyUpdate(); // Electrobun owns native replacement and approved relaunch.
	}
	async restart(_release: NativeRelease) {
		/* applyUpdate includes the native restart. */
	}
	async healthy(release: NativeRelease) {
		return Boolean(this.bootHash && this.bootHash === release.hash);
	}
	async confirm(release: NativeRelease) {
		confirmRecovery(this.folder, release.hash);
	}
	async rollback(_release: NativeRelease) {
		const plan = readRecovery(this.folder);
		if (plan) atomicJSON(plan.receipt, { hash: plan.hash, cancelled: true });
		restorePrevious(this.folder);
	}
}
