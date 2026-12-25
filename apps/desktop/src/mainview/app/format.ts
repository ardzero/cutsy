export const formatLength = (seconds: number) => {
	const s = Math.max(0, Math.round(seconds || 0));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const rest = String(s % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
};

export const formatTrim = (seconds: number) => {
	const ticks = Math.round(Math.max(0, seconds) * 10);
	return formatLength(Math.floor(ticks / 10)) + "." + (ticks % 10);
};
export const formatSize = (bytes: number) =>
	bytes >= 1e9
		? `${(bytes / 1e9).toFixed(1)} GB`
		: `${Math.max(1, Math.round(bytes / 1e6))} MB`;

export const dayKey = (time: number) => {
	const date = new Date(time);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export const clipPostText = (clip: {
	title: string;
	description: string;
	hashtags: string[];
}) =>
	[
		clip.title,
		clip.description,
		clip.hashtags.map((tag) => (tag.startsWith("#") ? tag : `#${tag}`)).join(" "),
	]
		.filter(Boolean)
		.join("\n\n");
