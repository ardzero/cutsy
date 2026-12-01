import { expect, test } from "bun:test";
import { followChat, type ChatTransport } from "../src/bun/backend/live/chat";
import { ChatSignals } from "../src/bun/backend/live/chat-signals";

test("Twitch reconnects, handles split IRC frames and closes owned transports", async () => {
	const controller = new AbortController();
	const signals = new ChatSignals();
	const sent: string[] = [];
	let connections = 0,
		closed = 0;
	const transport: ChatTransport = {
		connect: async () => {
			connections++;
			return {
				chunks: (async function* () {
					yield "PING :tmi.twitch.tv\r";
					yield "\n:person!user@host PRIVMSG #test :private body\r\n";
				})(),
				send: async (value) => {
					sent.push(value);
				},
				close: async () => {
					closed++;
				},
			};
		},
		recent: async () => {
			throw Error("unexpected polling");
		},
		wait: async () => {
			if (connections === 2) controller.abort();
		},
	};
	await followChat("twitch", "test", signals, transport, () => 120, controller.signal);
	expect(connections).toBe(2);
	expect(closed).toBe(2);
	expect(signals.total).toBe(2);
	expect(sent.filter((value) => value.startsWith("PONG"))).toHaveLength(2);
	expect([...signals.people.get(120)!]).toEqual(["person"]);
});

for (const platform of ["kick", "youtube"] as const) {
	test(`${platform} suppresses backlog after reconnect and deduplicates messages`, async () => {
		const controller = new AbortController();
		const signals = new ChatSignals();
		let page = 0;
		const transport: ChatTransport = {
			connect: async () => {
				throw Error("unexpected IRC");
			},
			recent: async () => {
				page++;
				if (page === 3) throw Error("disconnect");
				return {
					messages: [{ id: String(page), author: "viewer" }],
					waitMilliseconds: 0,
				};
			},
			wait: async () => {
				if (page === 5) controller.abort();
			},
		};
		await followChat(platform, "test", signals, transport, () => 100, controller.signal);
		expect(page).toBe(5);
		expect(signals.total).toBe(2);
	});
}
