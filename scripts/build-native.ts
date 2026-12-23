import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
if (process.platform === "darwin") {
	mkdirSync("native/out", { recursive: true });
	const build = Bun.spawnSync(
		[
			"clang",
			"-dynamiclib",
			"-fobjc-arc",
			"-O2",
			"-mmacosx-version-min=14.0",
			"-arch",
			"arm64",
			"-framework",
			"Cocoa",
			"-o",
			resolve("native/out/libcutsy.dylib"),
			resolve("native/macos/window_effects.m"),
		],
		{ stdout: "inherit", stderr: "inherit" },
	);
	if (build.exitCode !== 0) throw new Error("Native window effects build failed");
}
