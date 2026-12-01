// Adapted from reference's link composer. Copyright (c) 2026 reference contributors. MIT.
const pattern =
	/(https?:\/\/)?((?:[\w-]+\.)*(?:youtube\.com|youtu\.be|twitch\.tv|kick\.com)\/[^\s<>"']+)/gi;
export function pickLinks(value: string): string[] {
	return [
		...new Set(
			[...value.matchAll(pattern)].map((match) =>
				(match[1] ? match[0] : `https://${match[2]}`).replace(/[),.!?]+$/, ""),
			),
		),
	];
}
export function isChannel(value: string): boolean {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	const host = url.hostname.replace(/^www\./, "").toLowerCase();
	if (["twitch.tv", "kick.com"].includes(host))
		return /^\/[A-Za-z0-9_]+\/?$/.test(url.pathname);
	return (
		host === "youtube.com" &&
		/^\/(?:@[^/]+|channel\/[^/]+)\/?(?:live|videos|streams)?\/?$/.test(url.pathname)
	);
}
export const channelNote =
	"That's a channel, not a video. To clip their live streams, add them as a streamer and press Start recording.";
