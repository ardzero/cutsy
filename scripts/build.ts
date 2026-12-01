for (const command of [
	["bunx", "--no-install", "vite", "build"],
	["bun", "build", "src/worker/index.ts", "--target=bun", "--outdir=dist/worker"],
	["bun", "scripts/build-native.ts"],
]) {
	const process = Bun.spawn(command, { stdout: "inherit", stderr: "inherit" });
	if ((await process.exited) !== 0) throw new Error(`Build failed: ${command.join(" ")}`);
}
