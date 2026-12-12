import { test, expect } from "bun:test";
import {
	mkdtempSync,
	mkdirSync,
	writeFileSync,
	readFileSync,
	rmSync,
	existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import {
	NativeUpdates,
	type NativeUpdater,
	type NativeRelease,
} from "../src/bun/backend/native-updates";
import { recoverUpdate, type RecoveryPlan } from "../src/bun/backend/update-recovery";
import { ElectrobunUpdater } from "../src/bun/backend/electrobun-updater";
import { optionsSchema } from "../src/shared/model";
const release = { hash: "fixture-hash", version: "2" };
const fixture = () => {
	const dir = mkdtempSync(join(tmpdir(), "cutsy-native-update-"));
	return { dir, store: new Store(join(dir, "data")) };
};
const fake = () => {
	const calls: string[] = [];
	let boot = true,
		valid = true,
		fail = "",
		gate: Promise<void> | undefined;
	const mark = async (name: string) => {
		calls.push(name);
		if (name === fail) throw Error(name + " failed");
		if (name === "download" && gate) await gate;
	};
	const updater: NativeUpdater = {
		check: async () => {
			await mark("check");
			return release;
		},
		download: async () => mark("download"),
		verify: async () => {
			await mark("verify");
			return valid;
		},
		backup: async () => mark("backup"),
		install: async () => mark("install"),
		restart: async () => mark("restart"),
		healthy: async () => {
			await mark("healthy");
			return boot;
		},
		rollback: async () => mark("rollback"),
		confirm: async () => mark("confirm"),
	};
	return {
		calls,
		updater,
		setBoot: (v: boolean) => {
			boot = v;
		},
		setValid: (v: boolean) => {
			valid = v;
		},
		setFail: (v: string) => {
			fail = v;
		},
		setGate: (v: Promise<void>) => {
			gate = v;
		},
	};
};
test("native updates are disabled without release URL and automatic updates default off", async () => {
	const { dir, store } = fixture(),
		f = fake();
	try {
		const disabled = new NativeUpdates(store, f.updater, "", () => true);
		await disabled.installSoon();
		expect(disabled.canInstall()[0]).toBe(false);
		expect(f.calls).toEqual([]);
		const configured = new NativeUpdates(
			store,
			f.updater,
			"https://fixture.invalid/releases",
			() => true,
		);
		expect(configured.autoOn()).toBe(false);
		await configured.act();
		expect(f.calls).toEqual([]);
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("native update phases wait for jobs and recheck idleness after downloads", async () => {
	const { dir, store } = fixture(),
		f = fake();
	let idle = false;
	try {
		const u = new NativeUpdates(
			store,
			f.updater,
			"https://fixture.invalid/releases",
			() => idle,
			async () => {
				f.calls.push("flush editor");
			},
		);
		await u.installSoon();
		expect(u.state().phase).toBe("waiting");
		expect(f.calls).toEqual([]);
		idle = true;
		let releaseDownload: () => void = () => {};
		f.setGate(
			new Promise<void>((r) => {
				releaseDownload = r;
			}),
		);
		const run = u.act();
		while (!f.calls.includes("download")) await Promise.resolve();
		idle = false;
		releaseDownload();
		await run;
		expect(u.state().phase).toBe("waiting");
		expect(f.calls).not.toContain("backup");
		idle = true;
		await u.act();
		expect(f.calls.slice(-8)).toEqual([
			"download",
			"verify",
			"backup",
			"flush editor",
			"install",
			"restart",
			"healthy",
			"confirm",
		]);
		expect(store.get("internal.updateApplying", false)).toBe(false);
		expect(u.state().phase).toBe("idle");
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("native update integrity failure never installs and automatic failures latch by hash", async () => {
	const { dir, store } = fixture(),
		f = fake();
	try {
		f.setValid(false);
		store.set("autoUpdate", true);
		const u = new NativeUpdates(store, f.updater, "https://fixture.invalid", () => true);
		await u.act();
		expect(u.state().error).toContain("integrity");
		expect(f.calls).not.toContain("install");
		const count = f.calls.filter((c) => c === "download").length;
		await u.act();
		expect(f.calls.filter((c) => c === "download").length).toBe(count);
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
for (const failure of ["backup", "install", "restart"])
	test("native update rolls back after " + failure + " failure", async () => {
		const { dir, store } = fixture(),
			f = fake();
		f.setFail(failure);
		try {
			const u = new NativeUpdates(
				store,
				f.updater,
				"https://fixture.invalid",
				() => true,
			);
			await u.installSoon();
			expect(f.calls).toContain("rollback");
			expect(u.state().phase).toBe("failed");
			expect(store.get("internal.updateApplying", true)).toBe(false);
		} finally {
			store.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
test("new process confirms a healthy launch or rolls back an unconfirmed launch", async () => {
	const { dir, store } = fixture(),
		f = fake();
	f.setBoot(false);
	try {
		const u = new NativeUpdates(store, f.updater, "https://fixture.invalid", () => true);
		await u.installSoon();
		expect(u.state().phase).toBe("awaitingLaunch");
		const recovered = new NativeUpdates(
			store,
			f.updater,
			"https://fixture.invalid",
			() => true,
		);
		await recovered.act();
		expect(f.calls.at(-1)).toBe("rollback");
		expect(recovered.state().phase).toBe("failed");
		f.setBoot(true);
		await recovered.installSoon();
		expect(recovered.state().phase).toBe("idle");
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("native apply lease blocks claims and overlapping act calls share one run", async () => {
	const { dir, store } = fixture(),
		f = fake();
	try {
		const u = new NativeUpdates(store, f.updater, "https://fixture.invalid", () => true);
		const first = u.installSoon(),
			second = u.act();
		expect(first).toBe(second);
		await first;
		store.set("internal.updateApplying", true);
		const j = store.createJob("fixture", "url", optionsSchema.parse({}), "fixture");
		expect(store.claim()).toBeUndefined();
		store.set("internal.updateApplying", false);
		expect(store.claim()?.id).toBe(j.id);
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("failed-launch watchdog restores only fixture apps and healthy receipt leaves new app intact", async () => {
	const { dir, store } = fixture();
	try {
		const app = join(dir, "Cutsy.app"),
			backup = join(dir, "previous.app"),
			failed = join(dir, "failed.app"),
			receipt = join(dir, "receipt.json");
		mkdirSync(app);
		mkdirSync(backup);
		writeFileSync(join(app, "version"), "new");
		writeFileSync(join(backup, "version"), "old");
		const plan: RecoveryPlan = {
			app,
			backup,
			failed,
			hash: release.hash,
			deadline: 100,
			receipt,
			runtime: "fixture",
			script: "fixture",
		};
		let now = 0,
			launched = "";
		expect(
			await recoverUpdate(plan, {
				now: () => now,
				wait: async () => {
					now += 50;
				},
				stop: async () => {},
				launch: async (a) => {
					launched = a;
				},
			}),
		).toBe("rolledBack");
		expect(readFileSync(join(app, "version"), "utf8")).toBe("old");
		expect(launched).toBe(app);
		expect(existsSync(backup)).toBe(true);
		writeFileSync(receipt, JSON.stringify({ hash: release.hash, healthy: true }));
		now = 0;
		expect(
			await recoverUpdate(plan, {
				now: () => now,
				wait: async () => {
					now += 50;
				},
				stop: async () => {},
				launch: async () => {
					throw Error("must not launch");
				},
			}),
		).toBe("healthy");
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("Electrobun adapter validates release origin and verified prepared hash with fake native API", async () => {
	const { dir, store } = fixture();
	let ready = true,
		hash = release.hash;
	const calls: string[] = [];
	try {
		const api = {
			getLocalInfo: async () => ({
				hash: "old",
				baseUrl: "https://fixture.invalid",
				updateAuthority: "direct" as const,
			}),
			checkForUpdate: async () => ({ ...release, updateAvailable: true, error: "" }),
			downloadUpdate: async () => {
				calls.push("download");
			},
			updateInfo: () => ({ hash, updateReady: ready, error: "" }),
			applyUpdate: async () => {
				calls.push("apply");
			},
		};
		const adapter = new ElectrobunUpdater(
			api,
			"https://fixture.invalid",
			join(dir, "fixture.app"),
			join(dir, "updates"),
			"unused",
			"unused",
			() => {
				throw Error("must not supervise");
			},
		);
		expect(await adapter.check()).toEqual(release);
		await adapter.download(release);
		expect(await adapter.verify(release)).toBe(true);
		ready = false;
		expect(await adapter.verify(release)).toBe(false);
		ready = true;
		hash = "changed";
		expect(await adapter.verify(release)).toBe(false);
		const wrong = new ElectrobunUpdater(
			api,
			"https://wrong.invalid",
			"unused",
			"unused",
			"unused",
		);
		await expect(wrong.check()).rejects.toThrow("configuration");
		expect(calls).toEqual(["download"]);
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("refreshing availability cannot erase an awaiting-launch recovery state", async () => {
	const { dir, store } = fixture(),
		f = fake();
	f.setBoot(false);
	try {
		const u = new NativeUpdates(store, f.updater, "https://fixture.invalid", () => true);
		await u.installSoon();
		const before = f.calls.length;
		await u.checkOnly();
		expect(u.state().phase).toBe("awaitingLaunch");
		expect(f.calls.length).toBe(before);
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("automatic update preference persists and successful fake apply runs once", async () => {
	const { dir, store } = fixture(),
		f = fake();
	try {
		const u = new NativeUpdates(store, f.updater, "https://fixture.invalid", () => true);
		u.setAuto(true);
		await u.act();
		expect(u.autoOn()).toBe(true);
		expect(f.calls.filter((c) => c === "install").length).toBe(1);
		u.setAuto(false);
		expect(
			new NativeUpdates(store, f.updater, "https://fixture.invalid", () => true).autoOn(),
		).toBe(false);
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("an unsaved editor defers relaunch without installing or rolling back", async () => {
	const { dir, store } = fixture(),
		f = fake();
	try {
		const updates = new NativeUpdates(
			store,
			f.updater,
			"https://fixture.invalid/releases",
			() => true,
			async () => {
				throw Error("Save failed");
			},
			() => {
				f.calls.push("resume editing");
			},
		);
		await updates.installSoon();
		expect(updates.state().phase).toBe("waiting");
		expect(f.calls.at(-1)).toBe("resume editing");
		expect(f.calls).not.toContain("install");
		expect(f.calls).not.toContain("rollback");
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
