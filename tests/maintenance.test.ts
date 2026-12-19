import { test, expect } from "bun:test";
import {
	realpathSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
	mkdirSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { UsageLedger, usageContext } from "../src/bun/backend/usage";
import { Notices } from "../src/bun/backend/notices";
import { Storage, folderBytes } from "../src/bun/backend/storage";
import { Alerts } from "../src/bun/backend/alerts";
import { Updates, currentVersion } from "../src/bun/backend/updates";
import { modelPolicy, ModelProbes } from "../src/bun/backend/ai/discovery";
import fixture from "./fixtures/maintenance/discovery.json";
const temp = () => realpathSync(mkdtempSync(join(tmpdir(), "cutsy-b4-")));
const mocked = (f: (url: string, init?: RequestInit) => Promise<Response>) =>
	f as unknown as typeof fetch;
test("model ordering matches the frozen reference differential fixture", () =>
	expect(modelPolicy(fixture.ids)).toEqual(fixture.expected));
test("availability separates successful busy retired and quota-limited models and caches without key disclosure", async () => {
	const calls: string[] = [];
	const p = new ModelProbes(
		mocked(async (u) => {
			calls.push(u);
			return new Response("", {
				status: u.includes("/good:") ? 200 : u.includes("/busy:") ? 503 : 404,
			});
		}),
	);
	expect(
		await p.usable(["bad", "busy", "good"], "https://fixture.invalid/models", "mock"),
	).toEqual(["good", "busy"]);
	await p.usable(["bad"], "https://fixture.invalid/models", "mock");
	expect(calls.length).toBe(3);
	const quota = new ModelProbes(mocked(async () => new Response("", { status: 429 })));
	await expect(
		quota.usable(["limited"], "https://fixture.invalid", "mock"),
	).rejects.toThrow("429");
});
test("usage totals include more than the snapshot cap and propagate isolated context", () => {
	const dir = temp(),
		s = new Store(dir);
	try {
		const ledger = new UsageLedger(s);
		usageContext.run({ creator: "c", where: "video" }, () =>
			ledger.record(10, 2, "mock", "model", "pick", null),
		);
		for (let i = 0; i < 2001; i++) ledger.record(1, 0, "mock", "model", "fix", null);
		const summary = ledger.summary({ c: "Creator" });
		expect(summary.calls_total).toBe(2002);
		expect(summary.tokens_total).toBe(2013);
		expect(summary.by_creator).toContainEqual(["Creator", 12, 1]);
		expect(summary.recent.length).toBe(60);
		expect(summary.daily.length).toBe(30);
	} finally {
		s.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("notices deduplicate refs truncate fields retain 100 and persist read state", () => {
	const dir = temp(),
		s = new Store(dir);
	try {
		const n = new Notices(s);
		n.add("job", "a".repeat(200), "b".repeat(500), "", "same");
		n.add("job", "duplicate", "", "", "same");
		expect(n.mine().items[0]!.title.length).toBe(160);
		expect(n.unread()).toBe(1);
		for (let i = 0; i < 105; i++) n.add("job", String(i));
		expect(n.mine(100).items.length).toBe(100);
		n.readAll();
		expect(new Notices(s).unread()).toBe(0);
	} finally {
		s.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("storage accounts fixture bytes avoids symlinks rejects overlapping folders and stages cancellation", () => {
	const dir = temp();
	const root = join(dir, "data"),
		target = join(dir, "new");
	mkdirSync(root);
	writeFileSync(join(root, "video"), "1234");
	symlinkSync(root, join(root, "loop"));
	try {
		expect(folderBytes(root)).toBe(4);
		const storage = new Storage(root, join(dir, "storage.json"), false, 0);
		expect(() => storage.change(join(root, "nested"))).toThrow("outside");
		expect(() => storage.change(dir)).toThrow("outside");
		expect(storage.change(target)).toEqual({ path: target, move: true });
		expect(storage.pending()).toBe(target);
		storage.cancelChange();
		expect(storage.pending()).toBe("");
		expect(() => new Storage(root, join(dir, "fixed.json"), true).change(target)).toThrow(
			"CUTSY_DATA",
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test("alerts suppress mentions bound messages hide tokens and gate daily digest", async () => {
	const dir = temp(),
		s = new Store(dir);
	const requests: {
		url: string;
		body: {
			allowed_mentions?: { parse: string[] };
			content?: string;
			text?: string;
		};
	}[] = [];
	try {
		const config = {
			discordWebhook: "https://discord.com/api/webhooks/mock/mock",
			telegramToken: "mock-token",
			telegramChat: "123",
			digestHour: 9,
			lastDigest: "",
		};
		const b = new Alerts(
			() => config,
			new Notices(s),
			mocked(async (url, init) => {
				requests.push({ url, body: JSON.parse(String(init?.body)) });
				return new Response("{}");
			}),
		);
		expect(await b.send("@everyone " + "x".repeat(5000))).toEqual([]);
		expect(requests[0]!.body.allowed_mentions).toEqual({ parse: [] });
		expect(requests[0]!.body.content.length).toBe(1900);
		expect(requests[1]!.body.text.length).toBe(3900);
		const bad = new Alerts(
			() => config,
			new Notices(s),
			mocked(async () => {
				throw new Error(config.telegramToken);
			}),
		);
		expect((await bad.send("test")).join()).not.toContain(config.telegramToken);
		const now = new Date(2026, 11, 2, 9);
		await b.digest(
			async () => "summary",
			(d) => {
				config.lastDigest = d;
			},
			now,
		);
		const count = requests.length;
		await b.digest(
			async () => "summary",
			() => {},
			now,
		);
		expect(requests.length).toBe(count);
		expect(b.configured()).toBe(true);
	} finally {
		s.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
test("updates read local git fixtures cache comparisons and preserve offline results", async () => {
	const dir = temp(),
		s = new Store(join(dir, "data"));
	mkdirSync(join(dir, ".git", "refs", "heads"), { recursive: true });
	const here = "a".repeat(40),
		top = "b".repeat(40);
	writeFileSync(join(dir, ".git", "HEAD"), "ref: refs/heads/main");
	writeFileSync(join(dir, ".git", "refs", "heads", "main"), here);
	try {
		expect(currentVersion(dir)).toBe(here);
		let calls = 0,
			offline = false;
		const u = new Updates(
			s,
			here,
			() => top,
			mocked(async (url) => {
				calls++;
				if (offline) throw Error("offline");
				return url.includes("info/refs")
					? new Response("0000" + top + " refs/heads/main\x00")
					: Response.json({
							ahead_by: 2,
							commits: [
								{
									sha: top,
									commit: { message: "New\nbody", committer: { date: "2026-12-02" } },
								},
							],
						});
			}),
		);
		expect((await u.check())?.behind).toBe(2);
		expect(u.latest()?.restart).toBe(true);
		await u.check();
		expect(calls).toBe(2);
		offline = true;
		expect((await u.check(true))?.behind).toBe(2);
		expect(u.state().can).toBe(false);
		u.noteVersion(false);
		expect(u.updated()).toBeNull();
	} finally {
		s.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("purpose model overrides apply only to their configured provider", async () => {
	const { purposeModels, fixThinking } =
		await import("../src/bun/backend/ai/model-policy");
	const config = { provider: "gemini" as const, models: ["default"], baseUrl: "" };
	const env = {
		CUTSY_AI_PROVIDER: "gemini",
		CUTSY_AI_AUDIO_MODELS: "audio-a, audio-b",
		CUTSY_AI_FIX_MODELS: "fast",
		CUTSY_AI_FIX_THINKING: "low",
	};
	expect(purposeModels(config, "audio", env)).toEqual(["audio-a", "audio-b"]);
	expect(purposeModels({ ...config, provider: "openai" }, "fix", env)).toEqual([
		"default",
	]);
	expect(purposeModels({ ...config, provider: "openai" }, "audio", env)).toEqual([]);
	expect(fixThinking(config, env)).toBe("low");
});
test("every provider discovery uses mock transport and no Keychain", async () => {
	const { AIClient, providers } = await import("../src/bun/backend/ai");
	for (const provider of Object.keys(providers) as (keyof typeof providers)[]) {
		const dir = temp(),
			s = new Store(dir);
		try {
			s.set("ai", {
				provider,
				models: ["mock-text"],
				baseUrl: "https://fixture.invalid/v1",
			});
			const ai = new AIClient(
				s,
				mocked(async (url) => {
					if (url.includes(":generateContent")) return Response.json({});
					if (providers[provider].wire === "gemini")
						return Response.json({
							models: [
								{
									name: "models/mock-text",
									supportedGenerationMethods: ["generateContent"],
								},
								{
									name: "models/embedding",
									supportedGenerationMethods: ["embedContent"],
								},
							],
						});
					return Response.json([{ id: "mock-text" }, { id: "whisper-1" }]);
				}),
			);
			ai.key = async () => "mock";
			expect(await ai.models()).toEqual(["mock-text"]);
		} finally {
			s.close();
			rmSync(dir, { recursive: true, force: true });
		}
	}
});
