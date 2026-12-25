import { marked } from "marked";
import { REPO } from "@/lib/data/siteData";

export type TRelease = {
	name: string;
	tag: string;
	url: string;
	published: string;
	nightly: boolean;
	html: string;
};

const API = `https://api.github.com/repos/${new URL(REPO).pathname.slice(1)}/releases?per_page=20`;

type GitHubRelease = {
	name: string | null;
	tag_name: string;
	html_url: string;
	published_at: string | null;
	prerelease: boolean;
	draft: boolean;
	body: string | null;
};

// Release notes include PR titles from anyone, so raw HTML is dropped and links may only
// go to web pages, email or this site (no `javascript:` and the like).
const SAFE_HREF = /^(https?:|mailto:|\/|#)/i;
marked.use({
	renderer: { html: () => "" },
	walkTokens: (token) => {
		if ((token.type === "link" || token.type === "image") && !SAFE_HREF.test(token.href))
			token.href = "#";
	},
});

let cached: Promise<TRelease[]> | undefined;

/** Reads Cutsy's GitHub releases once per build. The site is static, so a redeploy picks up
 * new releases. An unreachable API gives an empty list, and pages link to GitHub instead. */
export const getReleases = () => {
	cached ??= (async () => {
		try {
			const token = process.env.GITHUB_TOKEN;
			const response = await fetch(API, {
				headers: token ? { authorization: `Bearer ${token}` } : {},
			});
			if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
			const releases = (await response.json()) as GitHubRelease[];
			return releases
				.filter((release) => !release.draft && release.tag_name !== "tools")
				.map((release) => ({
					name: release.name || release.tag_name,
					tag: release.tag_name,
					url: release.html_url,
					published: release.published_at ?? "",
					nightly: release.prerelease,
					html: marked.parse(release.body ?? "", { async: false }),
				}));
		} catch (error) {
			console.warn(`Could not load releases: ${String(error)}`);
			return [];
		}
	})();
	return cached;
};

/** The newest stable release, for the hero badge. */
export const getLatestStable = async () =>
	(await getReleases()).find((release) => !release.nightly);
