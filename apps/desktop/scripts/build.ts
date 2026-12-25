for (const command of [
	["bunx", "--no-install", "vite", "build"],
	["bun", "build", "src/worker/index.ts", "--target=bun", "--outdir=dist/worker"],
	[
		"bun",
		"build",
		"src/bun/backend/update-watchdog.ts",
		"--target=bun",
		"--outdir=dist/worker",
	],
	["bun", "scripts/build-native.ts"],
	["bun", "scripts/build-face-detector.ts"],
]) {
	const process = Bun.spawn(command, { stdout: "inherit", stderr: "inherit" });
	if ((await process.exited) !== 0) throw new Error(`Build failed: ${command.join(" ")}`);
}

await Bun.write(
	"dist/worker/data.trie",
	Bun.file("node_modules/unicode-properties/data.trie"),
);
