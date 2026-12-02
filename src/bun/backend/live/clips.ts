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

/** Match independently clocked audio using the densest one-second offset vote. */
export const alignLiveAudio = (
	heard: readonly import("../../../shared/model").Word[],
	words: readonly import("../../../shared/model").Word[],
	guess: number,
	duration: number,
) => {
	const key = (word: string) =>
		word
			.toLowerCase()
			.replace(/[ً-ْٰـ]/g, "")
			.replace(/[^\p{L}\p{N}]/gu, "");
	const at = new Map<string, number[]>();
	for (const word of words) {
		if (word.s < guess - 90 || word.s > guess + duration + 90) continue;
		const text = key(word.w);
		at.set(text, [...(at.get(text) ?? []), word.s]);
	}
	const votes = heard
		.flatMap((word) => {
			const text = key(word.w);
			if ([...text].length < 3) return [];
			return (at.get(text) ?? [])
				.map((time) => time - word.s)
				.filter((offset) => Math.abs(offset - guess) <= 90);
		})
		.sort((a, b) => a - b);
	let best: number[] = [],
		first = 0;
	for (let index = 0; index < votes.length; index++) {
		while (votes[index]! - votes[first]! > 1) first++;
		if (index - first + 1 > best.length) best = votes.slice(first, index + 1);
	}
	if (best.length < 4) return guess;
	const middle = Math.floor(best.length / 2);
	return best.length % 2 ? best[middle]! : (best[middle - 1]! + best[middle]!) / 2;
};

export const cutAlignedLiveClip = async (
	span: { start: number; end: number },
	initialFix: number,
	cut: (
		start: number,
		end: number,
	) => Promise<{ path: string; start: number; end: number }>,
	align: (
		source: { path: string; start: number; end: number },
		guess: number,
	) => Promise<number>,
	saveFix: (fix: number) => void,
) => {
	let fix = initialFix;
	for (let attempt = 0; attempt < 2; attempt++) {
		const source = await cut(Math.max(0, span.start - fix), Math.max(0, span.end - fix));
		const offset = await align(source, source.start + fix);
		fix = offset - source.start;
		saveFix(fix);
		const aligned = {
			...source,
			start: Math.round(offset * 100) / 100,
			end: Math.round((offset + source.end - source.start) * 100) / 100,
		};
		if (attempt || (aligned.start <= span.start + 1 && aligned.end >= span.end - 1))
			return aligned;
		rmSync(source.path, { force: true });
	}
	throw Error("Unable to retain live clip");
};
