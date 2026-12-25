import { version } from "./src/shared/version";
import { RELEASE_CHANNELS } from "./src/shared/release";
import type { ElectrobunConfig } from "electrobun";

// CUTSY_CHANNEL=nightly picks the nightly icon (build:canary sets it). The release workflow
// also sets CUTSY_RELEASE=1 so the build gets that channel's update URL.
const channel = process.env.CUTSY_CHANNEL === "nightly" ? "nightly" : "stable";
const icon = `icons/${channel}`;
const releaseURL = process.env.CUTSY_RELEASE ? RELEASE_CHANNELS[channel].url : "";

export default {
	app: { name: "Cutsy", identifier: "sh.nexzen.cutsy", version },
	release: {
		baseUrl: releaseURL,
		updateAuthority: releaseURL ? "direct" : "none",
	},
	runtime: { exitOnLastWindowClosed: process.platform !== "darwin" },
	build: {
		mainProcess: "bun",
		bun: { entrypoint: "src/bun/index.ts" },
		copy: {
			"node_modules/unicode-properties/data.trie": "bun/data.trie",
			"dist/index.html": "views/mainview/index.html",
			"dist/assets": "views/mainview/assets",
			"dist/worker": "worker",
			assets: "assets",
			...(process.platform === "darwin"
				? { "native/out/libcutsy.dylib": "native/libcutsy.dylib" }
				: {}),
			"../../LICENSE": "licenses/LICENSE",
		},
		watchIgnore: ["dist/**", "native/out/**"],
		mac: { bundleCEF: false, icons: `${icon}.iconset` },
		linux: { bundleCEF: false, icon: `${icon}.png` },
		win: { bundleCEF: false, icon: `${icon}.png` },
	},
} satisfies ElectrobunConfig;
