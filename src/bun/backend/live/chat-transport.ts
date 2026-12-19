import { connect } from "node:tls";
import { once } from "node:events";
import type { ChatTransport, RecentChatPage } from "./chat";
import { abortableWait } from "../pipeline/wait";

const request = async (url: string, signal: AbortSignal, body?: unknown) => {
	const response = await fetch(url, {
		signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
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

/** Read only anonymous chat. No message content leaves the transport. */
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
						await request(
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
					await request(`https://kick.com/api/v2/channels/${room}/messages`, signal),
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
			let raw: string;
			if (!cursor)
				raw = await request(
					`https://www.youtube.com/live_chat?v=${encodeURIComponent(channel)}`,
					signal,
				);
			else
				raw = await request(
					"https://www.youtube.com/youtubei/v1/live_chat/get_live_chat",
					signal,
					{
						context: { client: { clientName: "WEB", clientVersion: "2.20261201.01.00" } },
						continuation: cursor,
					},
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
