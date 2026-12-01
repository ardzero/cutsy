import { ChatSignals } from "./chat-signals";

export interface ChatConnection {
	chunks: AsyncIterable<string>;
	send(message: string): Promise<void>;
	close(): Promise<void>;
}
export interface RecentChatPage {
	messages: { id: string; author?: string }[];
	cursor?: string;
	waitMilliseconds?: number;
}
export interface ChatTransport {
	connect(channel: string, signal: AbortSignal): Promise<ChatConnection>;
	recent(
		platform: "kick" | "youtube",
		channel: string,
		cursor: string | undefined,
		signal: AbortSignal,
	): Promise<RecentChatPage>;
	wait(milliseconds: number, signal: AbortSignal): Promise<void>;
}

/** Transports never expose message bodies to recording state. Reconnection resets backlog suppression. */
export const followChat = async (
	platform: "twitch" | "kick" | "youtube",
	channel: string,
	signals: ChatSignals,
	transport: ChatTransport,
	second: () => number,
	signal: AbortSignal,
	online: (connected: boolean) => void = () => {},
) => {
	if (!/^[A-Za-z0-9_@-]{1,128}$/.test(channel)) throw Error("Invalid chat channel");
	try {
		while (!signal.aborted) {
			let connection: ChatConnection | null = null;
			try {
				signals.reconnect();
				if (platform === "twitch") {
					connection = await transport.connect(channel, signal);
					signal.throwIfAborted();
					await connection.send(
						`NICK justinfan12345\r\nJOIN #${channel.toLowerCase()}\r\n`,
					);
					online(true);
					let rest = "";
					for await (const chunk of connection.chunks) {
						signal.throwIfAborted();
						rest += chunk;
						if (rest.length > 65536) throw Error("Chat frame exceeded limit");
						const lines = rest.split("\r\n");
						rest = lines.pop()!;
						for (const line of lines) {
							const reply = signals.twitch(line, second());
							if (reply) await connection.send(reply);
						}
					}
				} else {
					let cursor: string | undefined;
					while (!signal.aborted) {
						const page = await transport.recent(platform, channel, cursor, signal);
						signal.throwIfAborted();
						signals.recent(page.messages, second());
						cursor = page.cursor;
						online(true);
						const wait = page.waitMilliseconds ?? 3000;
						await transport.wait(
							Number.isFinite(wait) ? Math.min(60000, Math.max(1000, wait)) : 3000,
							signal,
						);
					}
				}
			} catch (error) {
				if (signal.aborted) break;
			} finally {
				online(false);
				await connection?.close();
			}
			await transport.wait(platform === "twitch" ? 5000 : 30000, signal);
		}
	} catch (error) {
		if (!signal.aborted) throw error;
	} finally {
		online(false);
	}
};
