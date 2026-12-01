import { z } from "zod";
import { validateSourceUrl, type Media } from "../media";
import { run } from "../process";
import { normalizeLiveUrl } from "./watch-policy";

const infoSchema = z.object({
	is_live: z.boolean().optional(),
	title: z.string().optional(),
	description: z.string().optional(),
	id: z.union([z.string(), z.number()]).optional(),
	uploader: z.string().optional(),
	channel: z.string().optional(),
	url: z.string().optional(),
	requested_formats: z.array(z.object({ url: z.string().optional() })).optional(),
});
export class NotLive extends Error {}
export const liveMetadata = (raw: unknown) => {
	const info = infoSchema.parse(raw);
	if (!info.is_live) throw new NotLive("This channel is not live right now.");
	const urls = (info.requested_formats?.length ? info.requested_formats : [info]).flatMap(
		(format) => (format.url ? [format.url] : []),
	);
	if (!urls.length || urls.length > 2)
		throw new NotLive("Could not open the live stream.");
	for (const value of urls) {
		const url = new URL(value);
		if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
			throw new NotLive("Could not open the live stream.");
	}
	let title = info.title ?? "";
	if (title.includes("(live)") && info.description)
		title = info.description.split(/\r?\n/)[0]!.slice(0, 120);
	return {
		urls,
		title,
		id: String(info.id ?? ""),
		uploader: info.uploader || info.channel || "",
	};
};

/** The bounded subprocess runner owns yt-dlp, cancellation and process-group teardown. */
export const resolveLive = async (
	media: Pick<Media, "downloaderArgs">,
	url: string,
	height = 720,
	signal?: AbortSignal,
	execute: typeof run = run,
) => {
	if (!Number.isSafeInteger(height) || height < 144 || height > 4320)
		throw Error("Invalid live recording height");
	const source = validateSourceUrl(normalizeLiveUrl(url));
	const { stdout } = await execute(
		[
			...media.downloaderArgs(),
			"--quiet",
			"--no-warnings",
			"--skip-download",
			"--dump-single-json",
			"--format",
			`b[height<=${height}]/bv*[height<=${height}]+ba/b`,
			source,
		],
		{ signal, timeout: 60000, outputLimit: 2000000 },
	);
	return liveMetadata(JSON.parse(stdout));
};
