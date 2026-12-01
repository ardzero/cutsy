import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { RollingBuffer } from "../src/bun/backend/live/buffer";
import { manualSpan, retainLiveClip } from "../src/bun/backend/live/clips";

test("manual retained clip pins boundary pieces until its atomic copy finishes", async () => {
	const directory = mkdtempSync(join(tmpdir(), "cutsy-clip-boundary-"));
	try {
		for (let i = 0; i < 3; i++)
			writeFileSync(join(directory, `p01_0000${i}.ts`), "fixture");
		writeFileSync(
			join(directory, "p01.csv"),
			"p01_00000.ts,0,6\np01_00001.ts,6,12\np01_00002.ts,12,18\n",
		);
		const buffer = new RollingBuffer(directory);
		await buffer.scan(async () => 6);
		const output = join(directory, "clip.ts");
		const retained = await retainLiveClip(
			buffer,
			4,
			10,
			output,
			"fixture",
			undefined,
			async (command) => {
				buffer.retain(0);
				expect(existsSync(join(directory, "p01_00000.ts"))).toBe(true);
				expect(existsSync(join(directory, "p01_00001.ts"))).toBe(true);
				writeFileSync(command.at(-1)!, "retained");
				return { stdout: "", stderr: "" };
			},
		);
		expect(retained).toEqual({ path: output, start: 0, end: 12 });
		buffer.retain(0);
		expect(existsSync(join(directory, "p01_00000.ts"))).toBe(false);
		expect(readdirSync(directory).some((name) => name.endsWith(".concat"))).toBe(false);
		expect(manualSpan(16000 * 20, 18, 8)).toEqual({ start: 10, end: 18 });
		await expect(retainLiveClip(buffer, 0, 10, output, "fixture")).rejects.toThrow();
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
