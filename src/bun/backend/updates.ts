import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
	cpSync,
	createReadStream,
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { createZstdDecompress } from "node:zlib";
import { z } from "zod";
import { RELEASE_CHANNELS, type ReleaseChannel } from "../../shared/release";
import { version } from "../../shared/version";
import { run } from "./process";
import { atomicJSON, readJSON } from "./storage";
import type { Store } from "./store";

export interface NativeRelease {
	hash: string;
	version: string;
}

export interface NativeUpdater {
	check(): Promise<NativeRelease | null>;
	download(release: NativeRelease): Promise<void>;
	verify(release: NativeRelease): Promise<boolean>;
	backup(release: NativeRelease): Promise<void>;
	install(release: NativeRelease): Promise<void>;
	restart(release: NativeRelease): Promise<void>;
	healthy(release: NativeRelease): Promise<boolean>;
	rollback(release: NativeRelease): Promise<void>;
	confirm(release: NativeRelease): Promise<void>;
	/** Why the last install attempt failed, when the native updater recorded it. */
	failure?(): string;
}

const PHASE_PERCENT = {
	idle: 0,
	checking: 5,
	waiting: 10,
	downloading: 30,
	verifying: 60,
	backingUp: 70,
	installing: 80,
	restarting: 90,
	awaitingLaunch: 95,
	rollingBack: 0,
	failed: 0,
};

export type InstallPhase = keyof typeof PHASE_PERCENT;

const emptyState = () => ({
	phase: "idle" as InstallPhase,
	release: null as NativeRelease | null,
	error: "",
	failed: "",
	manual: false,
	/** Set while installing another release channel's build instead of an update. */
	switching: "" as ReleaseChannel | "",
});

type InstallState = ReturnType<typeof emptyState>;

const ACTIVE_PHASES = new Set<InstallPhase>([
	"installing",
	"restarting",
	"awaitingLaunch",
]);
const ROLLBACK_PHASES = new Set<InstallPhase>([
	...ACTIVE_PHASES,
	"backingUp",
	"rollingBack",
]);

const isUnsettled = (phase: InstallPhase) =>
	ACTIVE_PHASES.has(phase) || phase === "rollingBack";

const CHECK_FAILED = "Could not check for updates.";

export class NativeUpdates {
	private operation: Promise<void> | null = null;
	private timer: ReturnType<typeof setInterval> | undefined;
	private stopped = false;
	/** Builds the updater that installs another channel; unset where switching is unsupported. */
	switcher?: (channel: ReleaseChannel) => NativeUpdater;

	constructor(
		readonly store: Store,
		readonly updater: NativeUpdater | undefined,
		readonly releaseURL: string,
		readonly idle: () => boolean,
		readonly beforeInstall?: () => Promise<void>,
		readonly resumeEditor?: () => void,
	) {}

	private read = () =>
		this.store.get<InstallState>("internal.nativeUpdate", emptyState());
	private enter = (phase: InstallPhase) => this.write({ phase });
	private setApplying = (on: boolean) => this.store.set("internal.updateApplying", on);
	private write = (patch: Partial<InstallState>) =>
		this.store.set("internal.nativeUpdate", { ...this.read(), ...patch });
	autoOn = () => this.store.get<boolean>("autoUpdate", false) === true;

	setAuto(on: boolean) {
		this.store.set("autoUpdate", on);
		if (on) void this.act();
	}

	canInstall(): [boolean, string] {
		if (!this.updater) return [false, "The native updater is unavailable."];
		try {
			const u = new URL(this.releaseURL);
			if (u.protocol !== "https:" || u.username || u.password) throw Error();
		} catch {
			return [false, "Configure a secure release URL before enabling updates."];
		}
		return [true, ""];
	}

	state() {
		const s = this.read();
		const [can, why] = this.canInstall();
		return {
			can,
			why,
			auto: this.autoOn(),
			doing: s.phase === "idle" ? "" : s.phase,
			error: s.error,
			percent: PHASE_PERCENT[s.phase],
			version: s.release?.version ?? "",
			phase: s.phase,
			manual: s.manual,
			switching: s.switching,
			canSwitch: Boolean(this.switcher),
		};
	}

	start() {
		if (this.timer || this.stopped) return;
		this.timer = setInterval(() => void this.tick(), 60000);
		void this.tick();
	}

	stop() {
		this.stopped = true;
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
	}

	private tick() {
		const { manual, phase } = this.read();
		return this.autoOn() || manual || isUnsettled(phase) ? this.act() : this.checkOnly();
	}

	private guard(fn: () => Promise<void>) {
		return (this.operation = fn().finally(() => {
			this.operation = null;
		}));
	}

	checkOnly(): Promise<void> {
		if (this.operation) return this.operation;
		if (
			this.stopped ||
			!this.canInstall()[0] ||
			!this.idle() ||
			!["idle", "waiting", "failed"].includes(this.read().phase)
		)
			return Promise.resolve();
		return this.guard(async () => {
			try {
				const release = await this.updater!.check();
				if (this.stopped) return;
				const { error } = this.read();
				// Keep why an install failed visible, but drop errors this check just disproved.
				this.write({
					release,
					phase: release ? "waiting" : "idle",
					error: release && error !== CHECK_FAILED ? error : "",
				});
			} catch {
				this.write({ error: CHECK_FAILED });
			}
		});
	}

	installSoon() {
		if (!this.canInstall()[0]) return Promise.resolve();
		this.write({ manual: true, error: "" });
		return this.act();
	}

	/** Installs the other channel's build over this one, then restarts into it. The library
	 * database is snapshotted first, since an older build may not read newer data. */
	switchChannel(channel: ReleaseChannel) {
		if (!this.switcher)
			throw Error("Switching channels is not supported on this platform yet.");
		if (this.operation || !["idle", "waiting", "failed"].includes(this.read().phase))
			throw Error("Wait for the current update to finish.");
		const backups = join(this.store.root, "backups");
		mkdirSync(backups, { recursive: true });
		const snapshot = join(backups, `before-${channel}.sqlite`);
		rmSync(snapshot, { force: true });
		this.store.db.run("VACUUM INTO ?", [snapshot]);
		this.write({ ...emptyState(), manual: true, switching: channel });
		return this.act();
	}

	/** Drops a channel switch that is still waiting for Cutsy to go idle. */
	cancelSwitch() {
		if (this.operation || this.read().phase !== "waiting")
			throw Error("The switch is already installing.");
		this.write(emptyState());
	}

	act() {
		if (this.operation) return this.operation;
		if (this.stopped || !this.canInstall()[0]) return Promise.resolve();
		return this.guard(() => this.run());
	}

	private async confirmLaunch(release: NativeRelease, failed = "") {
		await this.updater!.confirm(release);
		this.write({ ...emptyState(), failed });
		this.setApplying(false);
	}

	private async rollBack(release: NativeRelease, error: string) {
		this.write({ phase: "rollingBack", error, failed: release.hash });
		await this.updater!.rollback(release);
		this.write({ phase: "failed", manual: false, switching: "" });
		this.setApplying(false);
	}

	/** Finish an install that a restart interrupted: confirm it or roll it back. */
	private async settle(
		release: NativeRelease,
		{ phase, error, failed, switching }: InstallState,
	) {
		// Running that release, or a newer one the user installed by hand, means there is nothing
		// left to finish, and rolling back would downgrade them. A channel switch may go to an
		// older version, so only its hash can tell.
		if (
			(!switching && Bun.semver.order(version, release.version) >= 0) ||
			(await this.updater!.healthy(release))
		)
			await this.confirmLaunch(release, failed === release.hash ? "" : failed);
		else if (phase === "rollingBack") {
			if (this.idle()) await this.rollBack(release, error);
		} else if (!this.store.hasActiveWork(false))
			await this.rollBack(
				release,
				this.updater!.failure?.() || "The updated app did not confirm a healthy launch.",
			);
	}

	private async run() {
		let state = this.read();
		const updater =
			state.switching && this.switcher ? this.switcher(state.switching) : this.updater!;
		let editorHeld = false;
		const waitIfBusy = () => {
			if (this.idle()) return false;
			this.enter("waiting");
			return true;
		};
		try {
			if (state.release && isUnsettled(state.phase))
				return await this.settle(state.release, state);
			if ((!state.manual && !this.autoOn()) || waitIfBusy()) return;
			this.write({ phase: "checking", error: "" });
			const release = await updater.check();
			if (this.stopped) return;
			if (!release) return this.write({ ...emptyState(), failed: state.failed });
			if (release.hash === state.failed && !state.manual) return this.enter("failed");
			this.write({ release });
			if (waitIfBusy()) return;
			this.enter("downloading");
			await updater.download(release);
			if (this.stopped) return;
			this.enter("verifying");
			if (!(await updater.verify(release)))
				throw new Error("The update failed integrity verification.");
			if (waitIfBusy()) return;
			this.enter("backingUp");
			await updater.backup(release);
			if (this.stopped) return;
			try {
				editorHeld = true;
				await this.beforeInstall?.();
			} catch {
				return this.write({
					phase: "waiting",
					error: "Finish saving clip edits before restarting.",
				});
			}
			if (this.stopped) return;
			const acquired = this.store.db
				.transaction(() => {
					if (!this.idle()) return false;
					this.setApplying(true);
					return true;
				})
				.immediate();
			if (!acquired) return this.enter("waiting");
			this.enter("installing");
			await updater.install(release);
			this.enter("restarting");
			await updater.restart(release);
			this.enter("awaitingLaunch");
			if (await updater.healthy(release)) await this.confirmLaunch(release);
		} catch (error) {
			state = this.read();
			const message = error instanceof Error ? error.message : "Update failed";
			if (state.release && ROLLBACK_PHASES.has(state.phase)) {
				try {
					await this.rollBack(state.release, message);
				} catch {
					this.write({
						phase: "rollingBack",
						error: "Update rollback is pending; the previous release is retained.",
					});
				}
			} else
				this.write({
					phase: "failed",
					error: message,
					failed: state.release?.hash ?? "",
					manual: false,
					switching: "",
				});
			if (this.read().phase !== "rollingBack") this.setApplying(false);
		} finally {
			if (editorHeld && this.read().phase !== "awaitingLaunch") this.resumeEditor?.();
		}
	}
}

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

interface RecoveryReceipt {
	hash: string;
	healthy: boolean;
	cancelled?: boolean;
	pid?: number;
}

const remove = (path: string) => rmSync(path, { recursive: true, force: true });
const copyNew = (from: string, to: string) =>
	cpSync(from, to, { recursive: true, errorOnExist: true, force: false });
const restoreBundle = (plan: RecoveryPlan) => {
	if (!existsSync(plan.backup)) throw Error("The previous app backup is unavailable");
	const staging = join(dirname(plan.app), ".cutsy-rollback-staging.app");
	const displaced = join(dirname(plan.app), ".cutsy-rollback-displaced.app");
	remove(staging);
	copyNew(plan.backup, staging);
	if (existsSync(plan.app)) {
		remove(displaced);
		renameSync(plan.app, displaced);
	}
	try {
		renameSync(staging, plan.app);
	} catch (error) {
		if (!existsSync(plan.app) && existsSync(displaced)) renameSync(displaced, plan.app);
		throw error;
	}
	if (!existsSync(displaced)) return;
	if (existsSync(plan.failed)) remove(displaced);
	else renameSync(displaced, plan.failed);
};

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
		const receipt = readJSON<RecoveryReceipt>(plan.receipt);
		if (receipt?.hash === plan.hash) {
			if (receipt.cancelled) return "cancelled" as const;
			if (receipt.healthy) return "healthy" as const;
			if (receipt.pid) plan.pid = receipt.pid;
		}
		await ops.wait();
	}
	if (!existsSync(plan.backup)) throw new Error("The previous app backup is unavailable");
	if (plan.pid) await ops.stop(plan.pid);
	restoreBundle(plan);
	await ops.launch(plan.app);
	return "rolledBack" as const;
};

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
	private readonly planPath: string;

	constructor(
		readonly api: ElectrobunUpdateAPI,
		readonly releaseURL: string,
		readonly app: string,
		readonly folder: string,
		readonly script: string,
		readonly runtime = process.execPath,
		// Runs outside the app: Windows can't replace a folder that is a process's working directory.
		readonly supervise = (executable: string, args: string[]) => {
			// An unhandled spawn error would crash Cutsy mid-install.
			spawn(executable, args, { cwd: folder, detached: true, stdio: "ignore" })
				.on("error", (error) => console.error("Update watchdog failed to start", error))
				.unref();
		},
	) {
		this.planPath = join(folder, "recovery.json");
	}

	private plan = () => readJSON<RecoveryPlan>(this.planPath);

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

	private markReceipt(hash: string, healthy: boolean) {
		const plan = this.plan();
		if (plan?.hash === hash)
			atomicJSON(plan.receipt, { hash, healthy, pid: process.pid });
	}

	async started() {
		this.markReceipt((await this.local()).hash, false);
	}

	async bootReady() {
		this.bootHash = (await this.local()).hash;
		this.markReceipt(this.bootHash, true);
	}

	async check() {
		await this.local();
		const info = await this.api.checkForUpdate();
		if (info.error) throw Error(info.error);
		// Electrobun compares hashes only, so an older published build would count as an update.
		return info.updateAvailable && Bun.semver.order(info.version, version) > 0
			? { hash: info.hash, version: info.version }
			: null;
	}

	async download(release: NativeRelease) {
		await this.local();
		await this.api.downloadUpdate();
		if (this.api.updateInfo().hash !== release.hash)
			throw Error("The release changed during download.");
	}

	async verify(release: NativeRelease) {
		const info = this.api.updateInfo();
		return Boolean(
			release.hash && info.hash === release.hash && info.updateReady && !info.error,
		);
	}

	async backup(release: NativeRelease) {
		const old = this.plan();
		const receipt = old && readJSON<RecoveryReceipt>(old.receipt);
		if (receipt?.cancelled || (receipt?.healthy && receipt.hash === old?.hash))
			try {
				for (const path of [old!.backup, old!.failed, this.planPath]) remove(path);
			} catch {}
		mkdirSync(this.folder, { recursive: true });
		const backup = join(this.folder, "previous.app");
		if (existsSync(backup))
			throw new Error("An earlier update backup still needs reconciliation");
		const staged = join(this.folder, "backup.tmp");
		remove(staged);
		copyNew(this.app, staged);
		renameSync(staged, backup);
		// Windows only runs executables with an extension.
		const standalone = join(
			this.folder,
			process.platform === "win32" ? "update-runtime.exe" : "update-runtime",
		);
		const bundled = join(this.folder, "watchdog.js");
		cpSync(this.runtime, standalone);
		cpSync(this.script, bundled);
		const plan: RecoveryPlan = {
			app: this.app,
			backup,
			failed: join(this.folder, "failed.app"),
			hash: release.hash,
			deadline: Date.now() + 120000,
			receipt: join(this.folder, "receipt.json"),
			runtime: standalone,
			script: bundled,
		};
		rmSync(plan.receipt, { force: true });
		atomicJSON(this.planPath, plan);
	}

	async install(release: NativeRelease) {
		if (!(await this.verify(release)))
			throw Error("The prepared update is no longer valid.");
		this.armRecovery(release);
		await this.api.applyUpdate();
		// A failed apply resolves too, and only shows up here.
		const { error } = this.api.updateInfo();
		if (error) throw Error(error);
	}

	failure() {
		return this.api.updateInfo().error;
	}

	/** Starts the watchdog that restores the backup unless `release` reports a healthy boot. */
	armRecovery(release: NativeRelease) {
		const plan = this.plan();
		if (!plan || plan.hash !== release.hash || !existsSync(plan.backup))
			throw Error("The rollback backup is unavailable.");
		plan.deadline = Date.now() + 120000;
		atomicJSON(this.planPath, plan);
		this.supervise(plan.runtime, [plan.script, this.planPath]);
	}

	async restart(_release: NativeRelease) {}
	async healthy(release: NativeRelease) {
		return Boolean(this.bootHash && this.bootHash === release.hash);
	}
	async confirm(release: NativeRelease) {
		this.markReceipt(release.hash, true);
	}
	async rollback(_release: NativeRelease) {
		const plan = this.plan();
		if (!plan) return;
		atomicJSON(plan.receipt, { hash: plan.hash, cancelled: true });
		// Windows locks a running app, so an update only replaces it after it quits. Still running
		// means nothing was replaced, and there is nothing to restore.
		if (process.platform !== "win32" && existsSync(plan.backup)) restoreBundle(plan);
	}
}

/** Opens the macOS app at `app` after this process exits, so two builds never share the library. */
export const openAfterExit = (app: string) =>
	spawn(
		"/bin/sh",
		[
			"-c",
			'while kill -0 "$0" 2>/dev/null; do sleep 0.2; done; /usr/bin/open -n "$1"',
			`${process.pid}`,
			app,
		],
		{ detached: true, stdio: "ignore" },
	).unref();

const OS_NAMES: Partial<Record<NodeJS.Platform, string>> = {
	darwin: "macos",
	win32: "win",
};

const releaseManifest = z.object({
	identifier: z.string(),
	channel: z.string(),
	version: z.string(),
	hash: z.string().min(1),
	artifact: z.object({ file: z.string().regex(/^[\w.-]+$/) }),
});
const releaseChecksum = z.object({
	hash: z.string(),
	tarSha256: z.string().regex(/^[0-9a-f]{64}$/),
	tarSize: z.number().int().positive(),
});

const fetchJSON = async <T>(url: string, schema: z.ZodType<T>, fetcher: typeof fetch) => {
	const response = await fetcher(url, { signal: AbortSignal.timeout(30000) });
	if (!response.ok) throw Error(`No release found (HTTP ${response.status}).`);
	return schema.parse(await response.json());
};

/** Installs another release channel's build over this app on macOS, the way T3 Code swaps
 * tracks: same app path, other channel's bundle. Backup, health receipt and rollback come from
 * the base updater, so a switch that fails to boot restores this build. */
export class ChannelSwitch implements NativeUpdater {
	private checksum?: z.infer<typeof releaseChecksum>;
	private file = "";

	constructor(
		readonly base: ElectrobunUpdater,
		readonly channel: ReleaseChannel,
		readonly identifier: string,
		/** Quits this process and starts the app at the given path once it has exited. */
		readonly relaunch: (app: string) => void,
		readonly fetcher: typeof fetch = fetch,
	) {}

	private get prefix() {
		const { build, url } = RELEASE_CHANNELS[this.channel];
		return `${url}/${build}-${OS_NAMES[process.platform]}-${process.arch}`;
	}

	private get staging() {
		return join(this.base.folder, "switch");
	}

	private stagedApp() {
		if (!existsSync(this.staging)) return "";
		const app = readdirSync(this.staging).find((name) => name.endsWith(".app"));
		return app ? join(this.staging, app) : "";
	}

	async check() {
		const [manifest, checksum] = await Promise.all([
			fetchJSON(`${this.prefix}-update.json`, releaseManifest, this.fetcher),
			fetchJSON(`${this.prefix}-checksum.json`, releaseChecksum, this.fetcher),
		]);
		if (
			manifest.identifier !== this.identifier ||
			manifest.channel !== RELEASE_CHANNELS[this.channel].build ||
			checksum.hash !== manifest.hash
		)
			throw Error("The release metadata for that channel does not match Cutsy.");
		this.checksum = checksum;
		this.file = manifest.artifact.file;
		return { hash: manifest.hash, version: manifest.version };
	}

	async download(_release: NativeRelease) {
		const checksum = this.checksum;
		if (!checksum) throw Error("Check the channel before downloading.");
		remove(this.staging);
		mkdirSync(this.staging, { recursive: true });
		const response = await this.fetcher(
			`${RELEASE_CHANNELS[this.channel].url}/${this.file}`,
		);
		if (!response.ok) throw Error(`Download failed (HTTP ${response.status}).`);
		const archive = join(this.staging, "bundle.tar.zst");
		await Bun.write(archive, response);
		// The checksum covers the decompressed tar, so hash it while it streams to disk.
		const tar = join(this.staging, "bundle.tar");
		const hash = createHash("sha256");
		const writer = Bun.file(tar).writer();
		let size = 0;
		const decompressed = createReadStream(archive).pipe(createZstdDecompress());
		for await (const chunk of decompressed as AsyncIterable<Buffer>) {
			hash.update(chunk);
			size += chunk.byteLength;
			writer.write(chunk);
		}
		await writer.end();
		if (size !== checksum.tarSize || hash.digest("hex") !== checksum.tarSha256)
			throw Error("The downloaded build failed integrity verification.");
		await run(["/usr/bin/tar", "-xf", tar, "-C", this.staging]);
		for (const file of [archive, tar]) rmSync(file, { force: true });
	}

	async verify(_release: NativeRelease) {
		return Boolean(this.stagedApp());
	}

	backup(release: NativeRelease) {
		return this.base.backup(release);
	}

	async install(release: NativeRelease) {
		const staged = this.stagedApp();
		if (!staged) throw Error("The downloaded build is missing.");
		this.base.armRecovery(release);
		const displaced = `${this.base.app}.switching`;
		remove(displaced);
		renameSync(this.base.app, displaced);
		try {
			renameSync(staged, this.base.app);
		} catch (error) {
			renameSync(displaced, this.base.app);
			throw error;
		}
		remove(displaced);
		remove(this.staging);
	}

	async restart(_release: NativeRelease) {
		this.relaunch(this.base.app);
	}

	healthy(release: NativeRelease) {
		return this.base.healthy(release);
	}

	confirm(release: NativeRelease) {
		return this.base.confirm(release);
	}

	rollback(release: NativeRelease) {
		return this.base.rollback(release);
	}
}

export class Updates {
	native?: NativeUpdates;
	/** The running build's release channel; null for dev builds. */
	channel: ReleaseChannel | null = null;

	constructor(
		readonly store: Store,
		readonly running: string,
	) {}

	noteVersion(usedBefore: boolean, now = Date.now()) {
		if (!this.running) return;
		const had = this.store.get("internal.version", { version: "", updated: 0 });
		if (had.version !== this.running)
			this.store.set("internal.version", {
				version: this.running,
				updated: had.version || usedBefore ? now : 0,
			});
	}

	updated(now = Date.now()) {
		const had = this.store.get("internal.version", { version: "", updated: 0 });
		return had.updated && now - had.updated < 7 * 86400000
			? { version: had.version.slice(0, 7), at: had.updated / 1000 }
			: null;
	}

	state() {
		const about = { channel: this.channel, os: process.platform, arch: process.arch };
		return {
			...(this.native?.state() ?? {
				can: false,
				why: "Configure a native release URL before enabling updates.",
				auto: this.store.get<boolean>("autoUpdate", false),
				doing: "",
				error: "",
				percent: 0,
				version: this.running.slice(0, 7),
				phase: "idle" as InstallPhase,
				manual: false,
				switching: "" as const,
				canSwitch: false,
			}),
			...about,
		};
	}
}
