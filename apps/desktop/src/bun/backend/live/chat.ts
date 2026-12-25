import { once } from "node:events";
import { connect } from "node:tls";
import { abortableWait } from "../pipeline/stages";
import { withTimeout } from "../util";

/** Counts reaction activity without retaining chat content. All times use the recording clock. */
export class ChatSignals {
	readonly messages = new Map<number, number>();
	readonly people = new Map<number, Set<string>>();
	total = 0;
	private kept = 0;
	private seen = new Set<string>();
	private backlog = true;

	add(second: number, author?: string, count = 1) {
		if (!Number.isFinite(second) || second < 0 || !Number.isInteger(count) || count < 1)
			return;
		second = Math.floor(second);
		this.messages.set(second, (this.messages.get(second) ?? 0) + count);
		this.total += count;
		if (author) {
			const names = this.people.get(second) ?? new Set<string>();
			names.add(author.slice(0, 128).toLowerCase());
			this.people.set(second, names);
		}
		if (second - this.kept < 60) return;
		for (const time of this.people.keys())
			if (time < second - 600) this.people.delete(time);
		for (const time of this.messages.keys())
			if (time < second - 600) this.messages.delete(time);
		this.kept = second;
	}

	twitch(line: string, second: number): string | null {
		if (line.length > 8192) return null;
		if (line.startsWith("PING")) return "PONG :tmi.twitch.tv\r\n";
		if (!line.includes(" PRIVMSG #")) return null;
		const author = /^:([A-Za-z0-9_]{2,25})!/.exec(line)?.[1];
		this.add(second, author);
		return null;
	}

	recent(rows: readonly { id: string; author?: string }[], second: number) {
		for (const row of rows.slice(-400)) {
			if (!row.id || this.seen.has(row.id)) continue;
			if (!this.backlog) this.add(second, row.author);
			this.seen.add(row.id);
		}
		while (this.seen.size > 400) this.seen.delete(this.seen.values().next().value!);
		this.backlog = false;
	}

	reconnect() {
		this.backlog = true;
	}

	spike(start: number, end: number, elapsed: number) {
		if (!this.total || elapsed < 60) return false;
		const a = Math.trunc(start);
		const b = Math.trunc(end) + 6;
		let messages = 0;
		let people = 0;
		for (let second = a; second <= b; second++) {
			messages += this.messages.get(second) ?? 0;
			people += this.people.get(second)?.size ?? 0;
		}
		if (messages / (b - a + 1) <= Math.max((3 * this.total) / elapsed, 1)) return false;
		if (!this.people.size) return true;
		const average =
			[...this.people.values()].reduce((sum, names) => sum + names.size, 0) /
			this.people.size;
		return people / (b - a + 1) >= Math.max(2, 1.5 * average);
	}
}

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
			} catch {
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

const chatRequest = async (url: string, signal: AbortSignal, body?: unknown) => {
	const response = await fetch(url, {
		signal: withTimeout(20000, signal),
		headers: {
			"User-Agent": "Mozilla/5.0",
			Accept: "application/json",
			...(body ? { "Content-Type": "application/json" } : {}),
		},
		...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
	});
	if (!response.ok) throw Error(`Chat HTTP ${response.status}`);
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body!) {
		size += chunk.length;
		if (size > 4000000) {
			await response.body?.cancel().catch(() => {});
			throw Error("Chat response exceeded limit");
		}
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString("utf8");
};

export const youtubeChatPage = (raw: string): RecentChatPage => {
	const json = raw.trim().startsWith("{")
		? raw
		: /(?:var\s+)?ytInitialData\s*=\s*(\{[^\n]+?\});<\/script>/.exec(raw)?.[1];
	if (!json) throw Error("YouTube chat data unavailable");
	const data: unknown = JSON.parse(json);
	const messages: RecentChatPage["messages"] = [];
	let cursor: string | undefined;
	let waitMilliseconds = 3000;
	const visit = (value: unknown, depth = 0): void => {
		if (!value || typeof value !== "object" || depth > 60) return;
		if (Array.isArray(value)) {
			for (const row of value) visit(row, depth + 1);
			return;
		}
		const row = value as Record<string, unknown>;
		const renderer = row.liveChatTextMessageRenderer as
			| Record<string, unknown>
			| undefined;
		if (renderer && typeof renderer.id === "string")
			messages.push({
				id: renderer.id,
				author:
					typeof renderer.authorExternalChannelId === "string"
						? renderer.authorExternalChannelId
						: undefined,
			});
		for (const key of [
			"timedContinuationData",
			"invalidationContinuationData",
			"reloadContinuationData",
		]) {
			const continuation = row[key] as Record<string, unknown> | undefined;
			if (continuation && typeof continuation.continuation === "string") {
				cursor = continuation.continuation;
				if (typeof continuation.timeoutMs === "number")
					waitMilliseconds = Math.max(1000, Math.min(30000, continuation.timeoutMs));
			}
		}
		for (const child of Object.values(row)) visit(child, depth + 1);
	};
	visit(data);
	if (!cursor) throw Error("YouTube live chat unavailable");
	return { messages: messages.slice(-400), cursor, waitMilliseconds };
};

export const nativeChatTransport = (): ChatTransport => {
	const rooms = new Map<string, number>();
	return {
		wait: abortableWait,
		connect: async (_channel, signal) => {
			signal.throwIfAborted();
			const socket = connect({
				host: "irc.chat.twitch.tv",
				port: 6697,
				servername: "irc.chat.twitch.tv",
			});
			const handleAbort = () => socket.destroy();
			signal.addEventListener("abort", handleAbort, { once: true });
			socket.setTimeout(60000, () => socket.destroy(Error("Chat timed out")));
			try {
				await once(socket, "secureConnect", { signal });
			} catch (error) {
				socket.destroy();
				signal.removeEventListener("abort", handleAbort);
				throw error;
			}
			socket.setEncoding("utf8");
			return {
				chunks: socket as unknown as AsyncIterable<string>,
				send: async (message) => {
					if (
						!/^(?:NICK justinfan\d+\r\nJOIN #[a-z0-9_]+\r\n|PONG :tmi\.twitch\.tv\r\n)$/.test(
							message,
						)
					)
						throw Error("Unsupported chat command");
					socket.write(message);
				},
				close: async () => {
					signal.removeEventListener("abort", handleAbort);
					socket.destroy();
				},
			};
		},
		recent: async (platform, channel, cursor, signal): Promise<RecentChatPage> => {
			if (platform === "kick") {
				let room = rooms.get(channel);
				if (!room) {
					const data = JSON.parse(
						await chatRequest(
							`https://kick.com/api/v2/channels/${encodeURIComponent(channel)}`,
							signal,
						),
					);
					if (!Number.isSafeInteger(data.id) || data.id <= 0)
						throw Error("Chat room unavailable");
					room = data.id as number;
					rooms.set(channel, room);
				}
				const data = JSON.parse(
					await chatRequest(`https://kick.com/api/v2/channels/${room}/messages`, signal),
				);
				return {
					messages: (data.data?.messages ?? [])
						.slice(-400)
						.map((row: { id: unknown; sender?: { username?: string } }) => ({
							id: String(row.id ?? ""),
							author: row.sender?.username,
						})),
					waitMilliseconds: 3000,
				};
			}
			const raw = cursor
				? await chatRequest(
						"https://www.youtube.com/youtubei/v1/live_chat/get_live_chat",
						signal,
						{
							context: {
								client: { clientName: "WEB", clientVersion: "2.20261201.01.00" },
							},
							continuation: cursor,
						},
					)
				: await chatRequest(
						`https://www.youtube.com/live_chat?v=${encodeURIComponent(channel)}`,
						signal,
					);
			return youtubeChatPage(raw);
		},
	};
};

export const chatTarget = (
	source: string,
	videoId?: string,
): { platform: "twitch" | "kick" | "youtube"; channel: string } | null => {
	const url = new URL(source);
	const channel = url.pathname.split("/").filter(Boolean)[0];
	if (["twitch.tv", "www.twitch.tv"].includes(url.hostname) && channel)
		return { platform: "twitch", channel };
	if (["kick.com", "www.kick.com"].includes(url.hostname) && channel)
		return { platform: "kick", channel };
	if (["youtube.com", "www.youtube.com", "youtu.be"].includes(url.hostname)) {
		const id =
			videoId ||
			url.searchParams.get("v") ||
			(url.hostname === "youtu.be" ? channel : undefined);
		if (id) return { platform: "youtube", channel: id };
	}
	return null;
};
