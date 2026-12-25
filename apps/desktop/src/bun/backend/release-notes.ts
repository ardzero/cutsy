import { z } from "zod";
import { REPO } from "../../shared/release";

const MAX_ITEMS = 6;

const releaseSchema = z.object({
	body: z.string().nullable(),
	published_at: z.string().nullable(),
});

export type ReleaseNotes = {
	/** ISO time the release was published; empty for the rolling nightly, whose date is its first build. */
	published: string;
	items: string[];
	/** Bullets left out after the first MAX_ITEMS. */
	more: number;
};

const EMPTY: ReleaseNotes = { published: "", items: [], more: 0 };

/* Turns a release description into short bullets. GitHub's generated notes end each line
   with "by @author in <pull URL>", which the card leaves out. */
export const parseReleaseNotes = (body: string) =>
	body
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => /^[-*]\s+/.test(line))
		.map((line) =>
			line
				.replace(/^[-*]\s+/, "")
				.replace(/\s+by @\S+ in https?:\/\/\S+$/, "")
				.trim(),
		)
		.filter(Boolean);

const cache = new Map<string, ReleaseNotes>();

/** Reads the GitHub release for `version`, the way T3 Code shows its release feed in the update card. */
export const releaseNotes = async (
	version: string,
	fetcher: typeof fetch,
): Promise<ReleaseNotes> => {
	const cached = cache.get(version);
	if (cached) return cached;
	const nightly = version.includes("-nightly");
	const tag = nightly ? "nightly" : `v${version}`;
	const repo = new URL(REPO).pathname.slice(1);
	const response = await fetcher(
		`https://api.github.com/repos/${repo}/releases/tags/${tag}`,
		{
			headers: { Accept: "application/vnd.github+json" },
		},
	);
	if (!response.ok) return EMPTY;
	const release = releaseSchema.parse(await response.json());
	const all = parseReleaseNotes(release.body ?? "");
	const notes = {
		published: nightly ? "" : (release.published_at ?? ""),
		items: all.slice(0, MAX_ITEMS),
		more: Math.max(0, all.length - MAX_ITEMS),
	};
	cache.set(version, notes);
	return notes;
};
