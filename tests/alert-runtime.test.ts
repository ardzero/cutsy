import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { optionsSchema } from "../src/shared/model";
import { AlertRuntime, KeepAwake } from "../src/bun/backend/alert-runtime";
const fixture = () => {
	const dir = mkdtempSync(join(tmpdir(), "cutsy-alert-runtime-"));
	return { dir, store: new Store(dir) };
};
const config = {
	discordWebhook: "https://discord.com/api/webhooks/mock/mock",
	telegramToken: "",
	telegramChat: "",
	digestHour: 9,
	lastDigest: "",
};
const fetcher = (f: () => Promise<Response>) => f as unknown as typeof fetch;
test("job and live transitions enqueue deduplicated alerts across worker Store connections", async () => {
	const { dir, store } = fixture();
	const worker = new Store(dir);
	const sent: string[] = [];
	try {
		const live = worker.createJob(
			"https://fixture.invalid/live",
			"live",
			optionsSchema.parse({}),
			"Live fixture",
		);
		worker.patchJob(live.id, { state: "running" });
		worker.patchJob(live.id, { state: "running" });
		worker.patchJob(live.id, { state: "failed", error: "fixture error" });
		worker.event(
			"Recording failed",
			"Live fixture: fixture error",
			"job:" + live.id + ":failed",
		);
		const runtime = new AlertRuntime(
			store,
			async () => ({ ...config, digestHour: 20 }),
			(async (_url, init) => {
				sent.push(JSON.parse(String(init?.body)).content);
				return Response.json({});
			}) as typeof fetch,
			new KeepAwake(() => {
				throw Error("must not spawn");
			}, "darwin"),
			() => new Date(2026, 11, 2, 9),
		);
		await runtime.tick();
		await runtime.tick();
		runtime.stop();
		expect(sent.length).toBe(2);
		expect(sent[0]).toContain("Recording started");
		expect(sent[1]).toContain("Recording failed");
		expect(store.job(live.id)?.state).toBe("failed");
	} finally {
		worker.close();
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("alert failures are terminal isolated and never retried after an ambiguous crash", async () => {
	const { dir, store } = fixture();
	try {
		store.event("Video failed", "fixture");
		const runtime = new AlertRuntime(
			store,
			async () => ({ ...config, digestHour: 20 }),
			fetcher(async () => {
				throw Error("mock secret");
			}),
			new KeepAwake(() => {
				throw Error("spawn");
			}, "darwin"),
		);
		await runtime.tick();
		expect(
			store.db
				.query<{ state: string; error: string | null }, []>(
					"SELECT state,error FROM alert_outbox",
				)
				.get(),
		).toEqual({ state: "failed", error: "Discord: could not connect" });
		store.db.exec("UPDATE alert_outbox SET state='sending'");
		const recovered = new AlertRuntime(
			store,
			async () => config,
			fetcher(async () => {
				throw Error("must not send");
			}),
		);
		expect(
			store.db.query<{ state: string }, []>("SELECT state FROM alert_outbox").get()
				?.state,
		).toBe("uncertain");
		runtime.stop();
		recovered.stop();
		store.db.exec("DROP TABLE notices; CREATE TABLE notices(broken TEXT)");
		expect(() => store.event("Video failed", "isolated")).not.toThrow();
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("digest runs once at the configured local hour including after runtime restart", async () => {
	const { dir, store } = fixture();
	let count = 0;
	const getConfig = async () => ({ ...config, ...store.get("alerts", {}) });
	try {
		const runtime = new AlertRuntime(
			store,
			getConfig,
			fetcher(async () => {
				count++;
				return Response.json({});
			}),
			new KeepAwake(),
			() => new Date(2026, 11, 2, 9, 30),
		);
		await runtime.tick();
		await runtime.tick();
		expect(count).toBe(1);
		runtime.stop();
		const restarted = new AlertRuntime(
			store,
			getConfig,
			fetcher(async () => {
				count++;
				return Response.json({});
			}),
			new KeepAwake(),
			() => new Date(2026, 11, 2, 9, 45),
		);
		await restarted.tick();
		expect(count).toBe(1);
		restarted.stop();
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("caffeinate is opt-in busy-only and killed on stop without launching a real child", async () => {
	const commands: string[][] = [];
	let kills = 0,
		resolveExit: () => void = () => {};
	const awake = new KeepAwake(
		(args) => {
			commands.push(args);
			return {
				kill: () => {
					kills++;
					resolveExit();
				},
				exited: new Promise<void>((r) => {
					resolveExit = r;
				}),
			};
		},
		"darwin",
		123,
	);
	awake.update(false, true);
	expect(commands.length).toBe(0);
	awake.update(true, true);
	awake.update(true, true);
	expect(commands).toEqual([["/usr/bin/caffeinate", "-i", "-w", "123"]]);
	awake.update(true, false);
	expect(kills).toBe(1);
	awake.update(true, true);
	awake.stop();
	expect(kills).toBe(2);
	awake.update(true, true);
	expect(commands.length).toBe(2);
});
