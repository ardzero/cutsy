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
}
export type InstallPhase =
	| "idle"
	| "checking"
	| "waiting"
	| "downloading"
	| "verifying"
	| "backingUp"
	| "installing"
	| "restarting"
	| "awaitingLaunch"
	| "rollingBack"
	| "failed";
interface InstallState {
	phase: InstallPhase;
	release: NativeRelease | null;
	error: string;
	failed: string;
	manual: boolean;
}
const empty = (): InstallState => ({
	phase: "idle",
	release: null,
	error: "",
	failed: "",
	manual: false,
});
export class NativeUpdates {
	private operation: Promise<void> | null = null;
	private timer: ReturnType<typeof setInterval> | undefined;
	private stopped = false;
	constructor(
		readonly store: Store,
		readonly updater: NativeUpdater | undefined,
		readonly releaseURL: string,
		readonly idle: () => boolean,
		readonly beforeInstall?: () => Promise<void>,
		readonly resumeEditor?: () => void,
	) {}
	private read() {
		return this.store.get<InstallState>("internal.nativeUpdate", empty());
	}
	private write(patch: Partial<InstallState>) {
		this.store.set("internal.nativeUpdate", { ...this.read(), ...patch });
	}
	autoOn() {
		return this.store.get<boolean>("autoUpdate", false) === true;
	}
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
		const s = this.read(),
			[can, why] = this.canInstall();
		const percent: Record<InstallPhase, number> = {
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
		return {
			can,
			why,
			auto: this.autoOn(),
			doing: s.phase === "idle" ? "" : s.phase,
			error: s.error,
			percent: percent[s.phase],
			version: s.release?.version ?? "",
			phase: s.phase,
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
		return this.autoOn() ||
			this.read().manual ||
			["installing", "restarting", "awaitingLaunch", "rollingBack"].includes(
				this.read().phase,
			)
			? this.act()
			: this.checkOnly();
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
		this.operation = (async () => {
			try {
				const release = await this.updater!.check();
				if (!this.stopped) this.write({ release, phase: release ? "waiting" : "idle" });
			} catch {
				this.write({ error: "Could not check for updates." });
			}
		})().finally(() => {
			this.operation = null;
		});
		return this.operation;
	}

	installSoon() {
		if (!this.canInstall()[0]) return Promise.resolve();
		this.write({ manual: true, error: "" });
		return this.act();
	}
	act() {
		if (this.operation) return this.operation;
		if (this.stopped || !this.canInstall()[0]) return Promise.resolve();
		this.operation = this.run().finally(() => {
			this.operation = null;
		});
		return this.operation;
	}
	private async rollBack(release: NativeRelease, error: string) {
		this.write({ phase: "rollingBack", error, failed: release.hash });
		await this.updater!.rollback(release);
		this.write({ phase: "failed", manual: false });
		this.store.set("internal.updateApplying", false);
	}
	private async run() {
		const updater = this.updater!;
		let state = this.read();
		let editorHeld = false;
		try {
			// Persisted install phases mean the old process may have died at any boundary.
			// Never repeat an ambiguous native apply; either confirm the boot or roll back.
			if (
				["installing", "restarting", "awaitingLaunch"].includes(state.phase) &&
				state.release
			) {
				if (await updater.healthy(state.release)) {
					await updater.confirm(state.release);
					this.write({ ...empty(), failed: state.failed });
					this.store.set("internal.updateApplying", false);
				} else if (!this.store.hasActiveWork(false))
					await this.rollBack(
						state.release,
						"The updated app did not confirm a healthy launch.",
					);
				return;
			}
			if (state.phase === "rollingBack" && state.release) {
				if (this.idle()) await this.rollBack(state.release, state.error);
				return;
			}
			if (!state.manual && !this.autoOn()) return;
			if (!this.idle()) {
				this.write({ phase: "waiting" });
				return;
			}
			this.write({ phase: "checking", error: "" });
			const release = await updater.check();
			if (this.stopped) return;
			if (!release) {
				this.write({ ...empty(), failed: state.failed });
				return;
			}
			if (release.hash === state.failed && !state.manual) {
				this.write({ phase: "failed" });
				return;
			}
			this.write({ release });
			if (!this.idle()) {
				this.write({ phase: "waiting" });
				return;
			}
			this.write({ phase: "downloading" });
			await updater.download(release);
			if (this.stopped) return;
			this.write({ phase: "verifying" });
			if (!(await updater.verify(release)))
				throw new Error("The update failed integrity verification.");
			if (!this.idle()) {
				this.write({ phase: "waiting" });
				return;
			}
			this.write({ phase: "backingUp" });
			await updater.backup(release);
			if (this.stopped) return;
			try {
				editorHeld = true;
				await this.beforeInstall?.();
			} catch {
				// A pending edit is a reason to wait, not an install failure requiring rollback.
				this.write({
					phase: "waiting",
					error: "Finish saving clip edits before restarting.",
				});
				return;
			}
			if (this.stopped) return;
			// The store lease blocks worker claims until native apply exits or fails.
			const acquired = this.store.db
				.transaction(() => {
					if (!this.idle()) return false;
					this.store.set("internal.updateApplying", true);
					return true;
				})
				.immediate();
			if (!acquired) {
				this.write({ phase: "waiting" });
				return;
			}
			this.write({ phase: "installing" });
			await updater.install(release);
			this.write({ phase: "restarting" });
			await updater.restart(release);
			this.write({ phase: "awaitingLaunch" });
			if (await updater.healthy(release)) {
				await updater.confirm(release);
				this.write(empty());
				this.store.set("internal.updateApplying", false);
			}
		} catch (error) {
			state = this.read();
			const message = error instanceof Error ? error.message : "Update failed";
			if (
				state.release &&
				[
					"backingUp",
					"installing",
					"restarting",
					"awaitingLaunch",
					"rollingBack",
				].includes(state.phase)
			) {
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
				});
			if (this.read().phase !== "rollingBack")
				this.store.set("internal.updateApplying", false);
		} finally {
			if (editorHeld && this.read().phase !== "awaitingLaunch") this.resumeEditor?.();
		}
	}
}
