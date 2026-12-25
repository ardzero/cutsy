// Regenerates icons/<channel>.iconset and icons/<channel>.png from icons/<channel>.svg.
// macOS only (qlmanage + sips). Run after editing an SVG: `bun scripts/build-icons.ts`.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = async (...command: string[]) => {
	const process = Bun.spawn(command, { stdout: "ignore", stderr: "inherit" });
	if ((await process.exited) !== 0) throw new Error(`Failed: ${command.join(" ")}`);
};

const ICONSET_SIZES = [16, 32, 128, 256, 512];

for (const channel of ["stable", "nightly"]) {
	const temp = mkdtempSync(join(tmpdir(), "cutsy-icon-"));
	await run("qlmanage", "-t", "-s", "1024", "-o", temp, `icons/${channel}.svg`);
	const master = join(temp, `${channel}.svg.png`);

	const iconset = `icons/${channel}.iconset`;
	rmSync(iconset, { recursive: true, force: true });
	mkdirSync(iconset);
	for (const size of ICONSET_SIZES) {
		await run(
			"sips",
			"-z",
			`${size}`,
			`${size}`,
			master,
			"--out",
			`${iconset}/icon_${size}x${size}.png`,
		);
		await run(
			"sips",
			"-z",
			`${size * 2}`,
			`${size * 2}`,
			master,
			"--out",
			`${iconset}/icon_${size}x${size}@2x.png`,
		);
	}
	// Windows and Linux take a single PNG.
	await run("sips", "-z", "256", "256", master, "--out", `icons/${channel}.png`);
	rmSync(temp, { recursive: true, force: true });
}
