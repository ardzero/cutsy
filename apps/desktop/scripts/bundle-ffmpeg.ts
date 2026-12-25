import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	realpathSync,
	renameSync,
	rmSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { run } from "../src/bun/backend/process";
import type { Artifact } from "../src/bun/backend/tools";

const prefix = process.argv[2] ?? "/private/tmp/cutsy-ffmpeg-install";
const stage = "/private/tmp/cutsy-ffmpeg-distribution";
rmSync(join(stage, "bin"), { recursive: true, force: true });
rmSync(join(stage, "lib"), { recursive: true, force: true });
mkdirSync(join(stage, "bin"), { recursive: true });
mkdirSync(join(stage, "lib"), { recursive: true });
mkdirSync(join(stage, "source"), { recursive: true });
const copied = new Map<string, string>();
const packages = new Map<string, string>();
async function relocate(source: string, destination: string): Promise<void> {
	const real = realpathSync(source);
	if (copied.has(real)) return;
	copied.set(real, destination);
	copyFileSync(real, destination);
	const output = await run(["/usr/bin/otool", "-L", real]);
	for (const line of output.stdout.split("\n").slice(1)) {
		const dependency = line.trim().split(" (")[0];
		if (!dependency?.startsWith("/opt/homebrew/")) continue;
		const resolved = realpathSync(dependency);
		if (resolved === real) continue;
		const target = join(stage, "lib", basename(resolved));
		await relocate(resolved, target);
		const relative = dirname(destination).endsWith("/bin")
			? `@loader_path/../lib/${basename(target)}`
			: `@loader_path/${basename(target)}`;
		await run([
			"/usr/bin/install_name_tool",
			"-change",
			dependency,
			relative,
			destination,
		]);
		const match = resolved.match(/^(\/opt\/homebrew\/Cellar\/([^/]+)\/[^/]+)/);
		if (match) packages.set(match[2]!, match[1]!);
	}
	if (destination.endsWith(".dylib"))
		await run([
			"/usr/bin/install_name_tool",
			"-id",
			`@rpath/${basename(destination)}`,
			destination,
		]);
	await run(["/usr/bin/codesign", "--force", "--sign", "-", destination]);
}
await relocate(join(prefix, "bin/ffmpeg"), join(stage, "bin/ffmpeg"));
await relocate(join(prefix, "bin/ffprobe"), join(stage, "bin/ffprobe"));
const config = (await run([join(stage, "bin/ffmpeg"), "-version"])).stdout;
if (
	config.includes("--enable-nonfree") ||
	!config.includes("--enable-libass") ||
	!config.includes("--enable-libx264") ||
	!config.includes("--enable-libdav1d") ||
	!config.includes("--enable-libzimg")
)
	throw new Error("Unacceptable ffmpeg configuration");
await Bun.write(join(stage, "BUILD-CONFIG.txt"), config);
copyFileSync(
	"/private/tmp/cutsy-ffmpeg-source.tar.xz",
	join(stage, "source/ffmpeg-8.0.1.tar.xz"),
);
copyFileSync(
	"/private/tmp/cutsy-ffmpeg-build/ffmpeg-8.0.1/ffbuild/config.mak",
	join(stage, "source/ffmpeg-config.mak"),
);
copyFileSync(
	"/private/tmp/cutsy-ffmpeg-build/ffmpeg-8.0.1/config.h",
	join(stage, "source/ffmpeg-config.h"),
);
copyFileSync(
	"/private/tmp/cutsy-ffmpeg-build/ffmpeg-8.0.1/COPYING.GPLv3",
	join(stage, "LICENSE"),
);
const sources: Record<string, unknown>[] = [];
for (const [name, folder] of packages) {
	const formulaPath = join(folder, ".brew", `${name}.rb`);
	const formula = await Bun.file(formulaPath).text();
	const sourceDir = join(stage, "source", name);
	mkdirSync(sourceDir, { recursive: true });
	copyFileSync(formulaPath, join(sourceDir, `${name}.rb`));
	const notices = readdirSync(folder).filter((file) =>
		/license|copying|notice|copyright/i.test(file),
	);
	for (const notice of notices)
		if (Bun.file(join(folder, notice)).size < 1000000)
			copyFileSync(join(folder, notice), join(sourceDir, notice));
	const url = formula.match(/^\s*url "([^"]+)"/m)?.[1];
	const expected = formula.match(/^\s*sha256 "([a-f0-9]{64})"/m)?.[1];
	const revision = formula.match(/revision: "([a-f0-9]{40})"/)?.[1];
	if (!url) throw new Error(`No source for ${name}`);
	if (["dav1d", "zimg", "openssl@4"].includes(name)) {
		if (!expected) throw new Error(`Missing source pin for ${name}`);
		if (
			name === "dav1d" &&
			expected !== "2abfb0c89212e6e4733a54e0ae509ec00a5b845a6360946f918806e14aedb011"
		)
			throw new Error("Unexpected dav1d source");
		sources.push({
			name,
			url,
			sha256: expected,
			sourceArchive:
				"Not included; permissive dependency. Pinned recipe and notices included.",
		});
		continue;
	}
	if (url.endsWith(".git") && revision) {
		const repo = join(sourceDir, "repository");
		if (!existsSync(repo))
			await run(["git", "clone", "--bare", url, repo], { timeout: 300000 });
		await run([
			"git",
			"-C",
			repo,
			"archive",
			"--format=tar.gz",
			`--output=${join(sourceDir, "source.tar.gz")}`,
			revision,
		]);
		sources.push({ name, url, revision });
	} else {
		if (!expected) throw new Error(`No source checksum for ${name}`);
		const archive = join(sourceDir, basename(new URL(url).pathname));
		if (!existsSync(archive)) {
			if (process.env.CUTSY_OFFLINE === "1")
				throw new Error(`Missing offline source archive: ${name}`);
			const response = await fetch(url);
			if (!response.ok) throw new Error(`Source ${name}: HTTP ${response.status}`);
			await Bun.write(archive, response);
		}
		const actual = createHash("sha256")
			.update(await Bun.file(archive).bytes())
			.digest("hex");
		if (actual !== expected) throw new Error(`Source checksum mismatch: ${name}`);
		sources.push({ name, url, sha256: expected });
	}
}
await Bun.write(join(stage, "source/SOURCES.json"), JSON.stringify(sources, null, 2));
await Bun.write(
	join(stage, "source/README.txt"),
	"Cutsy ffmpeg 8.0.1 GPLv3 distribution. GPL dependency source archives, permissive dependency source pins, installed Homebrew formula build recipes for dynamic dependencies, configure output and config.h are included here. macOS system libraries are supplied by the OS. The binaries were relocated to @loader_path and ad-hoc signed by scripts/bundle-ffmpeg.ts in the Cutsy source. No nonfree flags. Build ffmpeg with --enable-gpl --enable-version3 --enable-libass --enable-libx264 --enable-libdav1d --enable-libzimg --enable-videotoolbox --enable-audiotoolbox --enable-openssl --disable-doc --disable-debug --disable-ffplay --disable-shared --enable-static. Dependency .rb recipes contain the corresponding source build instructions and patches.\n",
);
mkdirSync("assets/tools", { recursive: true });
const destination = "assets/tools/ffmpeg-8.0.1-macos-arm64.tar.gz";
const archive = destination + ".candidate";
await run([
	"/usr/bin/tar",
	"-czf",
	archive,
	"-C",
	stage,
	"bin",
	"lib",
	"source",
	"LICENSE",
	"BUILD-CONFIG.txt",
]);
const hash = createHash("sha256")
	.update(await Bun.file(archive).bytes())
	.digest("hex");
const manifest = (await Bun.file("assets/tool-manifest.json").json()) as Artifact[];
const common = {
	version: "8.0.1-cutsy-2",
	url: "bundle:ffmpeg-8.0.1-macos-arm64.tar.gz",
	sha256: hash,
	archive: "tar.gz" as const,
	license: "GPL-3.0-or-later; dependency licenses included",
	source: "bundled source/ directory",
};
for (const id of ["ffmpeg", "ffprobe"]) {
	const artifact = { ...common, id, entry: `bin/${id}` };
	const index = manifest.findIndex((item) => item.id === id);
	if (index < 0) manifest.unshift(artifact);
	else manifest[index] = artifact;
}
// The previous bundle survives until native validation and candidate creation finish.
const testSource = process.env.CUTSY_FFMPEG_TEST_SOURCE;
if (!testSource)
	throw new Error(
		"Set CUTSY_FFMPEG_TEST_SOURCE to the retained AV1 fixture before publishing",
	);
await run([join(stage, "bin/ffprobe"), "-v", "error", "-show_streams", testSource]);
await run([
	join(stage, "bin/ffmpeg"),
	"-v",
	"error",
	"-ss",
	"30",
	"-i",
	testSource,
	"-t",
	"10",
	"-f",
	"null",
	"-",
]);
if (existsSync(destination)) copyFileSync(destination, destination + ".previous");
renameSync(archive, destination);
await Bun.write("assets/tool-manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(
	JSON.stringify({
		archive,
		sha256: hash,
		libraries: copied.size,
		sources: sources.length,
	}),
);
