import { createHash } from "node:crypto";
import { run } from "../src/bun/backend/process";

// Offline build from the retained, pinned upstream source and installed dependencies.
const archive = "/private/tmp/cutsy-ffmpeg-source.tar.xz";
const expected = "05ee0b03119b45c0bdb4df654b96802e909e0a752f72e4fe3794f487229e5a41";
const actual = createHash("sha256")
	.update(await Bun.file(archive).bytes())
	.digest("hex");
if (actual !== expected) throw new Error("FFmpeg source checksum mismatch");
const recipe = await Bun.file("/opt/homebrew/opt/dav1d/.brew/dav1d.rb").text();
if (
	!recipe.includes(
		'sha256 "2abfb0c89212e6e4733a54e0ae509ec00a5b845a6360946f918806e14aedb011"',
	)
)
	throw new Error("Unexpected dav1d source pin");
const source = "/private/tmp/cutsy-ffmpeg-build/ffmpeg-8.0.1";
const configure = [
	"./configure",
	"--prefix=/private/tmp/cutsy-ffmpeg-install",
	"--pkg-config=/private/tmp/cutsy-pkgconf/bin/pkgconf",
	"--enable-gpl",
	"--enable-version3",
	"--enable-libass",
	"--enable-libx264",
	"--enable-libdav1d",
	"--enable-libzimg",
	"--enable-videotoolbox",
	"--enable-audiotoolbox",
	"--enable-openssl",
	"--disable-doc",
	"--disable-debug",
	"--disable-ffplay",
	"--disable-shared",
	"--enable-static",
	"--extra-ldflags=-Wl,-headerpad_max_install_names",
];
for (const cmd of [configure, ["make", "-j8"], ["make", "install"]]) {
	const child = Bun.spawn(cmd, {
		cwd: source,
		env: {
			...process.env,
			PKG_CONFIG_PATH:
				"/opt/homebrew/lib/pkgconfig:/opt/homebrew/Library/Homebrew/os/mac/pkgconfig/26",
		},
		stdout: "inherit",
		stderr: "inherit",
	});
	if ((await child.exited) !== 0) throw new Error(`Build failed: ${cmd[0]}`);
}
await run(["bun", "scripts/bundle-ffmpeg.ts"]);
