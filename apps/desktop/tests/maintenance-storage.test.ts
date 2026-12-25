import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zstdCompressSync } from "node:zlib";
import { Alerts, AlertOutbox, KeepAwake } from "../src/bun/backend/alerts";
import { LoadMonitor, canAdmit } from "../src/bun/backend/load";
import { Notices } from "../src/bun/backend/maintenance";
import { Storage, cleanupStorage, resolveStorage } from "../src/bun/backend/storage";
import { Store } from "../src/bun/backend/store";
import { safeEntry, sha256 } from "../src/bun/backend/tools";
import {
	ChannelSwitch,
	ElectrobunUpdater,
	NativeUpdates,
	recoverUpdate,
	type NativeUpdater,
} from "../src/bun/backend/updates";

test("Storage migration moves workspace safely and rewrites SQLite paths", () => {
	const base = realpathSync(mkdtempSync(join(tmpdir(), "cutsy-mig-")));
	try {
		const source = join(base, "old");
		const target = join(base, "new");
		const choice = join(base, "storage.json");
		const store = new Store(source);
		store.set("samplePath", join(source, "clips", "a.mp4"));
		store.close();
		writeFileSync(join(source, "clips", "a.mp4"), "clip-bytes");

		const storage = new Storage(source, choice, false, 0);
		storage.change(target, true);
		expect(storage.pending()).toBe(target);

		const resolved = resolveStorage(source, choice, { minFreeBytes: 0 });
		expect(resolved).toBe(target);
		expect(existsSync(join(target, "clips", "a.mp4"))).toBe(true);

		const moved = new Store(target);
		try {
			expect(moved.get("samplePath", "")).toBe(join(target, "clips", "a.mp4"));
			expect(cleanupStorage(moved, 0).removed).toBe(0);
		} finally {
			moved.close();
		}
	} finally {
		rmSync(base, { recursive: true, force: true });
	}
});

test("Notices deduplicate, Alerts validate webhooks, and KeepAwake tracks busy state", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-alerts-"));
	const store = new Store(root);
	try {
		const notices = new Notices(store);
		notices.add("live", "Clip ready", "body", "", "ref-1");
		notices.add("live", "Clip ready dup", "body", "", "ref-1");
		expect(notices.mine().items).toHaveLength(1);
		expect(notices.unread()).toBe(1);
		notices.readAll();
		expect(notices.unread()).toBe(0);

		const sent: string[] = [];
		const alerts = new Alerts(
			() => ({
				discordWebhook: "https://discord.com/api/webhooks/1/abc",
				telegramToken: "",
				telegramChat: "",
				digestHour: 9,
				lastDigest: "",
			}),
			(async (url) => {
				sent.push(String(url));
				return new Response(null, { status: 204 });
			}) as unknown as typeof fetch,
		);
		expect(await alerts.send("hello")).toEqual([]);
		expect(sent).toHaveLength(1);

		const outbox = new AlertOutbox(store);
		outbox.enqueue("Title", "Detail", "r1");
		outbox.enqueue("Title", "Detail", "r1");
		expect(
			store.db.query<{ n: number }, []>("SELECT count(*) AS n FROM alert_outbox").get()
				?.n,
		).toBe(1);

		let killed = 0;
		const awake = new KeepAwake(
			() => ({
				kill: () => killed++,
				exited: new Promise(() => {}),
			}),
			"darwin",
			1234,
		);
		awake.update(true, true);
		awake.update(true, false);
		expect(killed).toBe(1);
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("NativeUpdates rolls back failed installs and ElectrobunUpdater validates release origin", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-upd-"));
	const store = new Store(root);
	try {
		const calls: string[] = [];
		const updater: NativeUpdater = {
			check: async () => ({ hash: "abc123", version: "1.1.0" }),
			download: async () => {
				calls.push("download");
			},
			verify: async () => true,
			backup: async () => {
				calls.push("backup");
			},
			install: async () => {
				throw new Error("disk full");
			},
			restart: async () => {},
			healthy: async () => false,
			rollback: async () => {
				calls.push("rollback");
			},
			confirm: async () => {},
		};
		const native = new NativeUpdates(
			store,
			updater,
			"https://updates.example.com/cutsy",
			() => true,
		);
		await native.installSoon();
		expect(calls).toEqual(["download", "backup", "rollback"]);
		expect(native.state().phase).toBe("failed");

		// A stuck rollback clears, without downgrading, once a build at least that new is running.
		const release = { hash: "old123", version: "0.0.9" };
		store.set("internal.nativeUpdate", {
			phase: "rollingBack",
			release,
			error: "Update rollback is pending; the previous release is retained.",
			failed: release.hash,
		});
		const reinstalled = new NativeUpdates(
			store,
			{
				...updater,
				rollback: async () => {
					calls.push("downgrade");
				},
			},
			"https://updates.example.com/cutsy",
			() => true,
		);
		await reinstalled.act();
		expect(reinstalled.state()).toMatchObject({ phase: "idle", error: "", version: "" });
		expect(calls).not.toContain("downgrade");

		// Switching to an older channel build is different: not running it means the switch failed.
		store.set("internal.nativeUpdate", {
			phase: "awaitingLaunch",
			release,
			error: "",
			failed: "",
			switching: "stable",
		});
		await reinstalled.act();
		expect(reinstalled.state()).toMatchObject({ phase: "failed", switching: "" });

		// Watchdog rollback restores backup when deadline expires without healthy receipt
		const app = join(root, "Cutsy.app");
		const backup = join(root, "previous.app");
		mkdirSync(app, { recursive: true });
		mkdirSync(backup, { recursive: true });
		writeFileSync(join(app, "v.txt"), "broken");
		writeFileSync(join(backup, "v.txt"), "good");
		let launched = "";
		const res = await recoverUpdate(
			{
				app,
				backup,
				failed: join(root, "failed.app"),
				hash: "abc123",
				deadline: 0,
				receipt: join(root, "receipt.json"),
				runtime: "",
				script: "",
			},
			{
				now: () => 10,
				wait: async () => {},
				stop: async () => {},
				launch: async (p) => {
					launched = p;
				},
			},
		);
		expect(res).toBe("rolledBack");
		expect(launched).toBe(app);
		expect(readFileSync(join(app, "v.txt"), "utf8")).toBe("good");

		const eb = new ElectrobunUpdater(
			{
				getLocalInfo: async () => ({
					hash: "h1",
					baseUrl: "https://other.example.com",
				}),
				checkForUpdate: async () => ({
					hash: "h2",
					version: "2.0.0",
					updateAvailable: true,
					error: "",
				}),
				downloadUpdate: async () => {},
				updateInfo: () => ({ hash: "h2", updateReady: true, error: "" }),
				applyUpdate: async () => {},
			},
			"https://updates.example.com",
			app,
			join(root, "rec"),
			"",
		);
		await expect(eb.check()).rejects.toThrow("does not match");
		const older = new ElectrobunUpdater(
			{
				...eb.api,
				getLocalInfo: async () => ({
					hash: "h1",
					baseUrl: "https://updates.example.com",
				}),
				checkForUpdate: async () => ({
					hash: "h0",
					version: "0.0.9",
					updateAvailable: true,
					error: "",
				}),
			},
			"https://updates.example.com",
			app,
			join(root, "rec"),
			"",
		);
		expect(await older.check()).toBeNull();
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("Tools path guards, sha256, and LoadMonitor admission", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-tools-"));
	try {
		expect(safeEntry("bin/ffmpeg")).toBe(true);
		expect(safeEntry("../evil")).toBe(false);
		expect(safeEntry("/abs/path")).toBe(false);
		const file = join(root, "data.txt");
		writeFileSync(file, "cutsy");
		expect(await sha256(file)).toHaveLength(64);

		const load = new LoadMonitor(root);
		expect(load.sample().diskFree).toBeGreaterThanOrEqual(0);
		expect(canAdmit(0, 0, true)).toBe(true);
		expect(canAdmit(1, 0, true, 10000, 2)).toBe(false);
		expect(canAdmit(1, 0, false, 10000, 2)).toBe(true);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test.skipIf(process.platform !== "darwin")(
	"switching channels swaps the app bundle in place and rejects tampered builds",
	async () => {
		const root = realpathSync(mkdtempSync(join(tmpdir(), "cutsy-switch-")));
		const store = new Store(join(root, "data"));
		try {
			const build = join(root, "build");
			mkdirSync(join(build, "Cutsy-canary.app/Contents"), { recursive: true });
			writeFileSync(join(build, "Cutsy-canary.app/Contents/build.txt"), "nightly");
			execFileSync("/usr/bin/tar", [
				"-cf",
				join(root, "bundle.tar"),
				"-C",
				build,
				"Cutsy-canary.app",
			]);
			const tar = readFileSync(join(root, "bundle.tar"));
			const prefix = `canary-macos-${process.arch}`;
			const manifest = {
				identifier: "sh.nexzen.cutsy",
				channel: "canary",
				version: "0.2.0-nightly.1",
				hash: "nightlyhash",
				artifact: { file: `${prefix}-Cutsy-canary.app.tar.zst` },
			};
			const serve = (archive: Uint8Array): typeof fetch =>
				Object.assign(
					async (input: string | URL | Request) => {
						const url = String(input);
						if (url.endsWith("-update.json")) return Response.json(manifest);
						if (url.endsWith("-checksum.json"))
							return Response.json({
								hash: manifest.hash,
								tarSha256: createHash("sha256").update(tar).digest("hex"),
								tarSize: tar.byteLength,
							});
						return new Response(archive);
					},
					{ preconnect: fetch.preconnect },
				);

			const app = join(root, "Applications/Cutsy.app");
			mkdirSync(join(app, "Contents"), { recursive: true });
			writeFileSync(join(app, "Contents/build.txt"), "stable");
			writeFileSync(join(root, "runtime"), "");
			const base = new ElectrobunUpdater(
				{
					getLocalInfo: async () => ({ hash: "stablehash", baseUrl: "https://x.test" }),
					checkForUpdate: async () => ({
						hash: "",
						version: "",
						updateAvailable: false,
						error: "",
					}),
					downloadUpdate: async () => {},
					updateInfo: () => ({ hash: "", updateReady: false, error: "" }),
					applyUpdate: async () => {},
				},
				"https://x.test",
				app,
				join(root, "updates"),
				join(root, "runtime"),
				join(root, "runtime"),
				() => {},
			);
			const relaunched: string[] = [];
			const switchWith = async (archive: Uint8Array) => {
				const native = new NativeUpdates(store, base, "https://x.test", () => true);
				native.switcher = (channel) =>
					new ChannelSwitch(
						base,
						channel,
						manifest.identifier,
						(path) => relaunched.push(path),
						serve(archive),
					);
				await native.switchChannel("nightly");
				return native.state();
			};

			const tampered = new Uint8Array(tar);
			tampered[tampered.length - 1] ^= 1;
			const failed = await switchWith(zstdCompressSync(tampered));
			expect(failed.error).toContain("integrity");
			expect(failed.switching).toBe("");
			expect(readFileSync(join(app, "Contents/build.txt"), "utf8")).toBe("stable");

			const switched = await switchWith(zstdCompressSync(tar));
			expect(switched.phase).toBe("awaitingLaunch");
			expect(relaunched).toEqual([app]);
			expect(readFileSync(join(app, "Contents/build.txt"), "utf8")).toBe("nightly");
			expect(existsSync(join(root, "updates/previous.app/Contents/build.txt"))).toBe(
				true,
			);
			expect(existsSync(join(store.root, "backups/before-nightly.sqlite"))).toBe(true);
		} finally {
			store.close();
			rmSync(root, { recursive: true, force: true });
		}
	},
);

test("A failed native install reports its cause and later checks recover", async () => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-upd-fail-"));
	const store = new Store(root);
	try {
		const app = join(root, "app");
		mkdirSync(app);
		writeFileSync(join(app, "v.txt"), "current");
		const script = join(root, "watchdog.js");
		writeFileSync(script, "");
		const release = { hash: "h2", version: "9.0.0" };
		let error = "";
		let online = true;
		const supervised: string[] = [];
		const updater = new ElectrobunUpdater(
			{
				getLocalInfo: async () => ({ hash: "h1", baseUrl: "https://x.test" }),
				checkForUpdate: async () => {
					if (!online) throw new Error("offline");
					return { ...release, updateAvailable: true, error: "" };
				},
				downloadUpdate: async () => {
					error = "";
				},
				updateInfo: () => ({ hash: release.hash, updateReady: true, error }),
				// Electrobun resolves here even when the install fails.
				applyUpdate: async () => {
					error = "Cannot apply update: AccessDenied";
				},
			},
			"https://x.test",
			app,
			join(root, "updates"),
			script,
			script,
			(executable) => supervised.push(executable),
		);
		const native = new NativeUpdates(store, updater, "https://x.test", () => true);
		await native.installSoon();
		expect(supervised).toHaveLength(1);
		expect(native.state()).toMatchObject({
			phase: "failed",
			error: "Cannot apply update: AccessDenied",
		});
		expect(readFileSync(join(app, "v.txt"), "utf8")).toBe("current");

		// The cause stays visible with the retry, and a connection error clears once back online.
		await native.checkOnly();
		expect(native.state()).toMatchObject({
			phase: "waiting",
			version: "9.0.0",
			error: "Cannot apply update: AccessDenied",
		});
		online = false;
		await native.checkOnly();
		expect(native.state().error).toBe("Could not check for updates.");
		online = true;
		await native.checkOnly();
		expect(native.state().error).toBe("");
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
