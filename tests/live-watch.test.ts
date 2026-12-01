import { expect, test } from "bun:test";
import { LiveWatcher, type WatchActions } from "../src/bun/backend/live/watch";
import {
	StartBackoff,
	type LiveWatchProfile,
} from "../src/bun/backend/live/watch-policy";

test("watch skip clears only after all channels go offline; failed starts back off", async () => {
	const profile: LiveWatchProfile = {
		id: "creator",
		name: "fixture",
		channel: "https://twitch.tv/test",
		channels: { kick: "https://kick.com/test" },
		autoWatch: true,
		skipStream: true,
	};
	const live = new Set([profile.channel]);
	let starts = 0,
		failures = 0;
	const actions: WatchActions = {
		active: () => false,
		resuming: () => false,
		full: () => false,
		preflight: async () => {},
		start: async () => {
			starts++;
			throw Error("fixture spawn failure");
		},
		failed: () => {
			failures++;
		},
	};
	const watcher = new LiveWatcher(
		{
			profiles: () => [profile],
			isLive: async (url) => live.has(url),
			clearSkip: () => {
				profile.skipStream = false;
			},
		},
		actions,
		new StartBackoff(() => 1000),
	);
	const signal = new AbortController().signal;
	await watcher.round(signal);
	expect(profile.skipStream).toBe(true);
	live.clear();
	await watcher.round(signal);
	expect(profile.skipStream).toBe(false);
	live.add(profile.channel);
	await watcher.round(signal);
	await watcher.round(signal);
	expect(starts).toBe(1);
	expect(failures).toBe(1);
});
