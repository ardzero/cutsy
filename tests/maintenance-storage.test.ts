import { expect, test } from "bun:test";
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
import { Alerts, AlertOutbox, KeepAwake } from "../src/bun/backend/alerts";
import { LoadMonitor, canAdmit } from "../src/bun/backend/load";
import { Notices } from "../src/bun/backend/maintenance";
import { Storage, cleanupStorage, resolveStorage } from "../src/bun/backend/storage";
import { Store } from "../src/bun/backend/store";
import { safeEntry, sha256 } from "../src/bun/backend/tools";
import {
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
		store.db.close();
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
