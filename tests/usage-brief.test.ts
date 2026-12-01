import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { UsageLedger } from "../src/bun/backend/usage";
import { AIClient } from "../src/bun/backend/ai";
test("usage brief includes current readiness provider model and expiring actionable warning", async () => {
	const dir = mkdtempSync(join(tmpdir(), "cutsy-usage-brief-")),
		store = new Store(dir);
	let now = new Date(2026, 11, 2, 12).getTime(),
		key = "mock";
	const ai = new AIClient(
		store,
		(async () => {
			throw Error("no network");
		}) as typeof fetch,
		async () => {},
		() => now,
	);
	ai.key = async () => key;
	try {
		store.set("ai", {
			provider: "openai",
			models: ["mock-model"],
			baseUrl: "https://fixture.invalid",
		});
		const ledger = new UsageLedger(store);
		ledger.record(12, 3, "mock", "mock-model", "fixture", null);
		store.db.query("UPDATE usage SET time=?").run(now - 86400000);
		ledger.record(5, 2, "mock", "mock-model", "fixture", null);
		store.db.query("UPDATE usage SET time=? WHERE id=2").run(now);
		ai.noteProblem(Error("HTTP 401 unauthorized"));
		const brief = ledger.brief(await ai.status(), now);
		expect(brief).toEqual({
			ready: true,
			provider: "OpenAI",
			model: "mock-model",
			today_calls: 1,
			today_tokens: 7,
			problem: "OpenAI refused the key. Paste a working key on the AI page.",
		});
		key = "";
		expect(ledger.brief(await ai.status(), now).ready).toBe(false);
		store.set("ai", { provider: "local", models: ["local-model"], baseUrl: "" });
		expect((await ai.status()).ready).toBe(true);
		now += 6 * 3600000;
		expect(ledger.brief(await ai.status(), now).problem).toBe("");
		const overview = ledger.overview(await ai.status(), {}, now);
		expect(overview.calls_total).toBe(2);
		expect(overview.tokens_total).toBe(22);
		expect(overview.model).toBe("local-model");
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("usage brief reads untruncated same-day totals and reflects writes without stale caches", () => {
	const dir = mkdtempSync(join(tmpdir(), "cutsy-usage-totals-")),
		store = new Store(dir);
	try {
		const ledger = new UsageLedger(store),
			status = { ready: true, provider: "fixture", model: "fixture", problem: "" };
		const insert = store.db.transaction(() => {
			for (let i = 0; i < 2005; i++)
				ledger.record(1, 2, "fixture", "fixture", "fixture", null);
		});
		insert();
		expect(ledger.brief(status).today_calls).toBe(2005);
		expect(ledger.brief(status).today_tokens).toBe(6015);
		ledger.record(2, 3, "fixture", "fixture", "fixture", null);
		expect(ledger.brief(status).today_tokens).toBe(6020);
	} finally {
		store.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
