import { ChatSignals } from "../src/bun/backend/live/chat-signals";

import clockFixture from "./fixtures/live/clock.json";
import { test, expect } from "bun:test";
import {
	SegmentClock,
	clipSpan,
	keepFrom,
	selectSegments,
} from "../src/bun/backend/live/segments";
import { normalizeLiveUrl, StartBackoff } from "../src/bun/backend/live/watch-policy";

test("live clock retains lost pieces but collapses stream clock resets and ad jumps", () => {
	const clock = new SegmentClock();
	const got = clock.place(
		1,
		[
			["p01_000.ts", "0", "6"],
			["p01_001.ts", "18", "24"],
			["p01_002.ts", "3600", "3600.02"],
			["p01_003.ts", "0", "6"],
		],
		() => 6,
	);
	expect(got.map(({ start, end }) => [start, end])).toEqual([
		[0, 6],
		[18, 24],
		[24, 30],
		[30, 36],
	]);
	expect(clock.state.fixed["p01_002.ts"]).toBe(6);
	expect(() => selectSegments(got, 3, 22)).toThrow("missing footage");
	expect(selectSegments(got, 22, 35)).toHaveLength(3);
});
test("recovery advances the clock through expired pieces and waiting clips pin the buffer", () => {
	const clock = new SegmentClock();
	expect(
		clock.place(
			1,
			[
				["p01_000.ts", "0", "6"],
				["p01_001.ts", "6", "12"],
			],
			() => 6,
			(name) => name.includes("001"),
		),
	).toEqual([{ name: "p01_001.ts", start: 6, end: 12 }]);
	expect(keepFrom(3600, 20, [{ start: 100, hasSource: false }])).toBe(62);
	expect(keepFrom(3600, 20, [{ start: 100, hasSource: true }])).toBe(2400);
	expect(clipSpan({ start: 2, end: 12.9 }, 3, 12)).toEqual([3, 12]);
	expect(clipSpan({ start: 2, end: 13.1 }, 3, 12)).toBeNull();
});
test("live startup retries use a fake clock and cap at six hours", () => {
	let now = 0;
	const backoff = new StartBackoff(() => now);
	const url = "https://youtube.com/@fixture";
	expect(normalizeLiveUrl(url)).toBe(url + "/live");
	expect(() => normalizeLiveUrl("https://youtube.com.evil.invalid/@fixture")).toThrow();
	backoff.fail(url);
	expect(backoff.remaining(url)).toBe(600_000);
	now += 600_000;
	expect(backoff.remaining(url)).toBe(0);
	backoff.fail(url);
	expect(backoff.remaining(url)).toBe(1_200_000);
	for (let index = 0; index < 20; index++) backoff.fail(url);
	expect(backoff.remaining(url)).toBe(21_600_000);
	backoff.clear(url);
	expect(backoff.remaining(url)).toBe(0);
});

test("segment placement matches the frozen Python differential fixture", () => {
	const clock = new SegmentClock();
	expect(clock.place(1, clockFixture.rows, () => clockFixture.measured)).toEqual(
		clockFixture.expected,
	);
});

test("chat parsing counts people, answers keepalive, and skips reconnect backlogs", () => {
	const chat = new ChatSignals();
	expect(chat.twitch("PING :tmi.twitch.tv", 0)).toBe("PONG :tmi.twitch.tv\r\n");
	chat.twitch(":fixture!user@host PRIVMSG #channel :GG", 61);
	chat.twitch(":fixture!user@host PRIVMSG #channel :GG", 61);
	expect(chat.messages.get(61)).toBe(2);
	expect(chat.people.get(61)?.size).toBe(1);
	chat.recent([{ id: "old" }], 62);
	chat.recent([{ id: "old" }, { id: "new", author: "other" }], 63);
	expect(chat.total).toBe(3);
	chat.reconnect();
	chat.recent([{ id: "backlog" }], 64);
	expect(chat.total).toBe(3);
	chat.add(800, "later");
	expect(chat.people.has(61)).toBe(false);
});
