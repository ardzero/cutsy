import type { TSiteData, TtwitterMetaData, TMetadataIcons, TLink } from "@/types";

// edit the webmanifest file in /public to change the name, short_name, and icons in android
// in webmanifest, theme_color is the color of the app icon's background and
export const siteData: TSiteData = {
	name: "Cutsy - Turn streams into captioned clips",
	shortName: "Cutsy",
	publisher: "cutsy.nexzen.sh",
	baseUrl: import.meta.env.SITE, // make sure to change the link in astro.config.mjs (may show type err until dev server is running)
	description:
		"Cutsy turns VODs and live streams from YouTube, Twitch and Kick into captioned vertical clips. AI picks the moments, and everything runs on your computer.",
	// regenerate with `bun run generate:og`
	ogImage: {
		src: "/ogImage.webp",
		alt: "Streams in. Clips out. The Cutsy app, ready to turn a stream into clips.",
		width: 2400,
		height: 1260,
	},
	metadata_color: {
		light: "#0a0a0a",
		dark: "#0a0a0a",
	},
	author: {
		name: "Ardzero",
		url: "https://ardzero.com",
	},
	keywords: [
		"Cutsy",
		"clips",
		"shorts",
		"vertical video",
		"captions",
		"Twitch",
		"Kick",
		"YouTube",
		"VOD",
		"livestream",
	],

	robotsDefault: { index: true, follow: true }, // use { index: false, follow: false } to hide the site from search engines
};

// regenerate with `bun run generate:icons` from favicon.svg in public folder
export const icons: TMetadataIcons = {
	icon: [
		{ url: "/favicon.svg", type: "image/svg+xml" },
		{ url: "/favicons/favicon.ico", sizes: "any" },
		{ url: "/favicons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
		{ url: "/favicons/favicon-48x48.png", sizes: "48x48", type: "image/png" },
	],
	shortcut: "/favicons/favicon.ico",
	apple: [{ url: "/favicons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
};

// these are defaults may get overwrited in specific routes
export const twitterMetaData: TtwitterMetaData = {
	card: "summary_large_image",
	title: siteData.name,
	description: siteData.description,
	image: siteData.ogImage.src,
	creator: "@ardzero_", //twitter username of author
};

export const REPO = "https://github.com/nexzenhq/cutsy";
const RELEASES = `${REPO}/releases`;

export const navLinks: TLink[] = [
	{ label: "Features", href: "/#features" },
	{ label: "Docs", href: "/docs" },
	{ label: "What's new", href: "/whats-new" },
];

export const footerLinks: { title: string; links: TLink[] }[] = [
	{
		title: "Product",
		links: [
			{ label: "Features", href: "/#features" },
			{ label: "Download", href: "/#download" },
			{ label: "What's new", href: "/whats-new" },
		],
	},
	{
		title: "Resources",
		links: [
			{ label: "Docs", href: "/docs" },
			{ label: "Source code", href: REPO, external: true },
			{ label: "Report a bug", href: `${REPO}/issues/new`, external: true },
		],
	},
];

/* Release asset names are fixed per channel, so these links always point at the newest build.
   They match the files .github/workflows/release.yml uploads. */
export const downloads = {
	stable: {
		label: "Stable",
		mac: `${RELEASES}/latest/download/macos-arm64-Cutsy.dmg`,
		win: `${RELEASES}/latest/download/win-x64-Cutsy-Setup.zip`,
		macFile: "Cutsy.dmg",
		winFile: "Cutsy-Setup.zip",
		notes: `${RELEASES}/latest`,
	},
	nightly: {
		label: "Nightly",
		mac: `${RELEASES}/download/nightly/canary-macos-arm64-Cutsy-canary.dmg`,
		win: `${RELEASES}/download/nightly/canary-win-x64-Cutsy-Setup-canary.zip`,
		macFile: "Cutsy-canary.dmg",
		winFile: "Cutsy-Setup-canary.zip",
		notes: `${RELEASES}/tag/nightly`,
	},
} as const;

export type TChannel = keyof typeof downloads;

export const SMART_APP_CONTROL_VIDEO = "https://www.youtube.com/watch?v=1m538XVvooU";
