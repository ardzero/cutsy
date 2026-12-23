import { version } from "./src/shared/version";
import type { ElectrobunConfig } from "electrobun";
export default {
	app: { name: "Cutsy", identifier: "com.ardzero.cutsy", version },
	release: {
		baseUrl: process.env.CUTSY_RELEASE_URL ?? "",
		updateAuthority: process.env.CUTSY_RELEASE_URL ? "direct" : "none",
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
			LICENSE: "licenses/LICENSE",
		},
		watchIgnore: ["dist/**", "native/out/**"],
		mac: { bundleCEF: false },
		linux: { bundleCEF: false },
		win: { bundleCEF: false },
	},
} satisfies ElectrobunConfig;
