const pattern =
	/(https?:\/\/)?((?:[\w-]+\.)*(?:youtube\.com|youtu\.be|twitch\.tv|kick\.com)\/[^\s<>"']+)/gi;

export const pickLinks = (value: string) => [
	...new Set(
		[...value.matchAll(pattern)].map((match) =>
			(match[1] ? match[0] : `https://${match[2]}`).replace(/[),.!?]+$/, ""),
		),
	),
];

export const isChannel = (value: string) => {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	const host = url.hostname.replace(/^www\./, "").toLowerCase();
	if (host === "twitch.tv" || host === "kick.com")
		return /^\/[A-Za-z0-9_]+\/?$/.test(url.pathname);
	return (
		host === "youtube.com" &&
		/^\/(?:@[^/]+|channel\/[^/]+)\/?(?:live|videos|streams)?\/?$/.test(url.pathname)
	);
};

export const channelNote =
	"That's a channel, not a video. To clip their live streams, add them as a streamer and press Start recording.";
