import { test, expect } from "bun:test";
import { chatTarget, youtubeChatPage } from "../src/bun/backend/live/chat-transport";
test("chat targets require provider host and resolved YouTube video", () => {
	expect(chatTarget("https://www.twitch.tv/tarik")).toEqual({
		platform: "twitch",
		channel: "tarik",
	});
	expect(chatTarget("https://twitch.tv.evil.test/tarik")).toBeNull();
	expect(chatTarget("https://youtube.com/@creator/live", "video123")).toEqual({
		platform: "youtube",
		channel: "video123",
	});
});
test("YouTube poll discards bodies and honors bounded continuation delay", () => {
	const data = {
		continuationContents: {
			liveChatContinuation: {
				actions: [
					{
						addChatItemAction: {
							item: {
								liveChatTextMessageRenderer: {
									id: "one",
									authorExternalChannelId: "person",
									message: { runs: [{ text: "private body" }] },
								},
							},
						},
					},
				],
				continuations: [
					{ timedContinuationData: { continuation: "next", timeoutMs: 100000 } },
				],
			},
		},
	};
	const page = youtubeChatPage(JSON.stringify(data));
	expect(page).toEqual({
		messages: [{ id: "one", author: "person" }],
		cursor: "next",
		waitMilliseconds: 30000,
	});
	expect(
		youtubeChatPage(`var ytInitialData = ${JSON.stringify(data)};</script>`),
	).toEqual(page);
	expect(() => youtubeChatPage("{}")).toThrow();
});
