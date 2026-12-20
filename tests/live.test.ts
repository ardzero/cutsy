import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	RollingBuffer,
	SegmentClock,
	clipSpan,
	finalizedRows,
	keepFrom,
	selectSegments,
} from "../src/bun/backend/live/buffer";
import {
	ChatSignals,
	chatTarget,
	followChat,
	youtubeChatPage,
} from "../src/bun/backend/live/chat";
import {
	NotLive,
	liveMetadata,
	normalizeLiveUrl,
	recoverRecording,
} from "../src/bun/backend/live/resolve";
import { LiveWatcher, StartBackoff } from "../src/bun/backend/live/watch";

test("SegmentClock and RollingBuffer place pieces, preserve gaps, and honor leases", async () => {
	const clock = new SegmentClock();
	const placed = clock.place(
		1,
		[
			["p1_0.ts", "0", "4"],
			["p1_1.ts", "10", "14"],
		],
		() => 4,
	);
	expect(placed[0]).toEqual({ name: "p1_0.ts", start: 0, end: 4 });
	expect(placed[1]).toEqual({ name: "p1_1.ts", start: 10, end: 14 });
	expect(keepFrom(600, 5, [{ start: 120, hasSource: false }])).toBe(82);
	expect(clipSpan({ start: 5, end: 15 }, 0, 20)).toEqual([5, 15]);
	expect(() => selectSegments(placed, 2, 12)).toThrow("missing footage");
	expect(finalizedRows("p1_0.ts,0,4\np1_1.ts,4,8")).toEqual([["p1_0.ts", "0", "4"]]);

	const dir = mkdtempSync(join(tmpdir(), "cutsy-live-"));
	try {
		writeFileSync(join(dir, "p1_0.ts"), "ts");
		writeFileSync(join(dir, "p1.csv"), "p1_0.ts,0,4\n");
		const buf = new RollingBuffer(dir);
		await buf.scan(async () => 4);
		expect(buf.segments).toHaveLength(1);
		const lease = buf.lease(0, 4);
		buf.retain(0);
		expect(buf.segments).toHaveLength(1);
		lease.release();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("ChatSignals handles Twitch IRC, backlog suppression, spikes, and YouTube chat parsing", async () => {
	const signals = new ChatSignals();
	expect(signals.twitch("PING :tmi.twitch.tv", 1)).toBe("PONG :tmi.twitch.tv\r\n");
	signals.twitch(":alice!alice@tmi.twitch.tv PRIVMSG #demo :pog", 10);
	expect(signals.total).toBe(1);

	signals.recent([{ id: "m1", author: "bob" }], 20);
	expect(signals.total).toBe(1);
	signals.recent(
		[
			{ id: "m1", author: "bob" },
			{ id: "m2", author: "carol" },
		],
		21,
	);
	expect(signals.total).toBe(2);

	expect(chatTarget("https://www.twitch.tv/shroud")).toEqual({
		platform: "twitch",
		channel: "shroud",
	});
	const page = youtubeChatPage(
		JSON.stringify({
			timedContinuationData: { continuation: "tok1", timeoutMs: 2500 },
			liveChatTextMessageRenderer: { id: "yt1", authorExternalChannelId: "u1" },
		}),
	);
	expect(page).toEqual({
		messages: [{ id: "yt1", author: "u1" }],
		cursor: "tok1",
		waitMilliseconds: 2500,
	});

	const controller = new AbortController();
	const sent: string[] = [];
	await followChat(
		"twitch",
		"demo",
		signals,
		{
			connect: async () => ({
				chunks: (async function* () {
					yield "PING :tmi.twitch.tv\r\n:dan!dan@tmi PRIVMSG #demo :hi\r\n";
					controller.abort();
				})(),
				send: async (msg) => {
					sent.push(msg);
				},
				close: async () => {},
			}),
			recent: async () => ({ messages: [] }),
			wait: async () => {},
		},
		() => 30,
		controller.signal,
	);
	expect(sent.some((m) => m.startsWith("PONG"))).toBe(true);
});

test("Live resolve, backoff, watcher, and recording recovery", async () => {
	expect(normalizeLiveUrl("https://www.youtube.com/@demo")).toBe(
		"https://www.youtube.com/@demo/live",
	);
	expect(
		liveMetadata({
			is_live: true,
			title: "Stream",
			url: "https://cdn.example/live.m3u8",
			id: "1",
			uploader: "Demo",
		}).urls,
	).toEqual(["https://cdn.example/live.m3u8"]);
	expect(() => liveMetadata({ is_live: false })).toThrow(NotLive);

	let now = 1000;
	const backoff = new StartBackoff(() => now);
	backoff.fail("https://www.twitch.tv/demo");
	expect(backoff.remaining("https://www.twitch.tv/demo")).toBe(600_000);
	now += 600_000;
	expect(backoff.remaining("https://www.twitch.tv/demo")).toBe(0);

	const started: string[] = [];
	const watcher = new LiveWatcher(
		{
			profiles: () => [
				{
					id: "c1",
					name: "Demo",
					channel: "https://www.twitch.tv/demo",
					channels: {},
					autoWatch: true,
					skipStream: false,
				},
			],
			isLive: async () => true,
			clearSkip: () => {},
		},
		{
			active: () => false,
			resuming: () => false,
			full: () => false,
			preflight: async () => {},
			start: async (_p, url) => {
				started.push(url);
			},
			failed: () => {},
		},
	);
	await watcher.round(new AbortController().signal);
	expect(started).toEqual(["https://www.twitch.tv/demo"]);

	let finished = 0;
	let attempts = 0;
	const outcome = await recoverRecording(
		{
			wait: async () => {},
			resolve: async () => {
				attempts++;
				if (attempts < 2) throw new Error("network");
			},
			allowed: () => true,
			resume: async () => false,
			finish: async () => {
				finished++;
			},
			fresh: async () => {},
		},
		new AbortController().signal,
	);
	expect(outcome).toBe("fresh");
	expect(finished).toBe(1);
});
