import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { run } from "../process";
import type { RollingBuffer } from "./buffer";

export const manualSpan = (samples: number, videoClock: number, seconds: number) => {
	if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 600)
		throw Error("Invalid manual clip length");
	const audioEnd = samples / 16000;
	const end = videoClock > 0 ? Math.min(audioEnd, videoClock) : audioEnd;
	if (end < 5) throw Error("Nothing has been recorded yet.");
	return { start: Math.max(0, end - seconds), end };
};

/** Retain whole finalized pieces while copying, so later trims keep context at both edges. */
export const retainLiveClip = async (
	buffer: RollingBuffer,
	start: number,
	end: number,
	output: string,
	ffmpeg: string,
	signal?: AbortSignal,
	execute: typeof run = run,
) => {
	const lease = buffer.lease(start, end);
	const id = randomUUID();
	const list = join(buffer.directory, `${id}.concat`);
	const temporary = join(dirname(output), `${id}.ts`);
	try {
		signal?.throwIfAborted();
		mkdirSync(dirname(output), { recursive: true });
		// Relative names are strictly validated by the buffer; concat safe mode remains enabled.
		writeFileSync(
			list,
			lease.segments.map((segment) => `file '${segment.name}'\n`).join(""),
		);
		await execute(
			[
				ffmpeg,
				"-nostdin",
				"-v",
				"error",
				"-f",
				"concat",
				"-safe",
				"1",
				"-i",
				list,
				"-map",
				"0:v:0",
				"-map",
				"0:a:0?",
				"-c",
				"copy",
				"-f",
				"mpegts",
				temporary,
			],
			{ signal, timeout: 120000 },
		);
		signal?.throwIfAborted();
		renameSync(temporary, output);
		return {
			path: output,
			start: lease.segments[0]!.start,
			end: lease.segments.at(-1)!.end,
		};
	} finally {
		rmSync(list, { force: true });
		rmSync(temporary, { force: true });
		lease.release();
	}
};
