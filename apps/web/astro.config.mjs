// @ts-check
import { defineConfig, fontProviders } from "astro/config";

import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";

// https://astro.build/config
export default defineConfig({
	// must include https:// in the url
	site: "https://cutsy.nexzen.sh",
	integrations: [sitemap({ filter: (url) => new URL(url).pathname !== "/demo" })],
	// The app links to /docs and /whats-new, so every page keeps one URL with no trailing slash.
	trailingSlash: "never",
	// Pages build to docs.html, which vercel.json serves at /docs (cleanUrls).
	build: { format: "file" },

	vite: {
		plugins: [tailwindcss()],
	},
	// Managed via Astro's Fonts API (https://docs.astro.build/en/guides/fonts/)
	fonts: [
		// bunestro:fonts:start
		{
			provider: fontProviders.fontsource(),
			name: "Sora",
			cssVariable: "--font-sora",
			weights: ["300 800"],
			fallbacks: ["sans-serif"],
		},
		{
			provider: fontProviders.fontsource(),
			name: "Bricolage Grotesque",
			cssVariable: "--font-bricolage",
			weights: ["200 800"],
			fallbacks: ["sans-serif"],
		},
		// bunestro:fonts:end
	],
});
