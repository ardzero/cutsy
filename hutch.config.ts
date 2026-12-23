// @hutch cli=0.30.0 cottontail=0.7.3
export default {
	packageManager: "bun",
	scripts: {
		install: ["hutch", "pm", "install", "--frozen-lockfile"],
		start: "hutch electrobun prepare && bun scripts/build.ts && hutch electrobun dev",
		dev: "hutch electrobun prepare && bun scripts/build.ts && hutch electrobun dev --watch",
		"start:hmr":
			"hutch electrobun prepare && bun scripts/build.ts && CUTSY_HMR=1 hutch electrobun dev",
		"dev:hmr": ["bunx", "concurrently", "hutch run hmr", "hutch run start:hmr"],
		hmr: "hutch electrobun prepare && bunx vite --port 5173",
		build:
			"hutch electrobun prepare && bun scripts/build.ts && hutch electrobun build --env=stable",
		"build:canary":
			"hutch electrobun prepare && bun scripts/build.ts && CUTSY_CHANNEL=nightly hutch electrobun build --env=canary",
	},
	electrobun: {
		version: "2.0.7",
	},
};
