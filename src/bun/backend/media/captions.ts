// Adapted from reference studio/media.py. Copyright (c) 2026 reference contributors. MIT.
import { z } from "zod";
import type { Word } from "../../../shared/model";
const segmentSchema = z.object({
	utf8: z.string().max(20000).nullish(),
	tOffsetMs: z.coerce.number().finite().nonnegative().optional(),
});
const eventSchema = z.object({
	tStartMs: z.coerce.number().finite().nonnegative().default(0),
	dDurationMs: z.coerce.number().finite().nonnegative().default(0),
	segs: z.array(segmentSchema).max(10000).nullish(),
});
const captionsSchema = z.object({ events: z.array(eventSchema).max(500000).nullish() });
const trackSchema = z.object({
	ext: z.string().optional(),
	url: z.string().max(16000).optional(),
});
const tracksSchema = z.record(z.string(), z.array(trackSchema).max(1000));
const metadataSchema = z.object({
	language: z.string().max(50).nullish(),
	automatic_captions: tracksSchema.nullish(),
	subtitles: tracksSchema.nullish(),
});
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function captionWords(value: unknown): Word[] {
	const data = captionsSchema.parse(value),
		output: { w: string; s: number }[] = [];
	for (const event of data.events ?? []) {
		const segments = (event.segs ?? []).filter((segment) => segment.utf8?.trim());
		if (!segments.length) continue;
		const timed = segments.length > 1 || Object.hasOwn(segments[0]!, "tOffsetMs");
		for (const segment of segments) {
			const parts = segment.utf8!.trim().split(/\s+/);
			for (let n = 0; n < parts.length; n++) {
				const word = parts[n]!;
				if (/^[\[(].*[\])]$/.test(word) || ["[", "]", "__"].includes(word)) continue;
				const at = timed
					? event.tStartMs + (segment.tOffsetMs ?? 0)
					: event.tStartMs + (event.dDurationMs * n) / Math.max(1, parts.length);
				output.push({ w: [...word].slice(0, 200).join(""), s: round(at / 1000) });
			}
		}
	}
	output.sort((a, b) => a.s - b.s);
	return output.map((word, i) => ({
		...word,
		e: round(
			Math.max(word.s + 0.08, Math.min(output[i + 1]?.s ?? word.s + 0.4, word.s + 0.6)),
		),
	}));
}
export function selectSpokenTrack(
	value: unknown,
): { url: string; language: string } | null {
	const data = metadataSchema.parse(value),
		automatic = data.automatic_captions ?? {};
	const language = (data.language ?? "").trim().toLowerCase(),
		base = language.split("-")[0] ?? "";
	const candidates = [`${language}-orig`, language, `${base}-orig`, base];
	const key =
		candidates.find((candidate) => candidate && Object.hasOwn(automatic, candidate)) ??
		Object.keys(automatic).find((key) => key.endsWith("-orig"));
	if (!key) return null;
	const track = automatic[key]?.find((track) => track.ext === "json3" && track.url);
	return track?.url ? { url: track.url, language: key.replaceAll("-orig", "") } : null;
}
export function selectEnglishTrack(value: unknown): string | null {
	const data = metadataSchema.parse(value);
	for (const group of [data.subtitles ?? {}, data.automatic_captions ?? {}])
		for (const language of ["en", "en-US", "en-GB"]) {
			const track = group[language]?.find((track) => track.ext === "json3" && track.url);
			if (track?.url) return track.url;
		}
	return null;
}
export function isYoutube(value: string): boolean {
	try {
		const url = new URL(value);
		return ["youtube.com", "youtu.be"].some(
			(domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
		);
	} catch {
		return false;
	}
}
export function captionURL(value: string): string {
	const url = new URL(value);
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		url.port ||
		!(url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com"))
	)
		throw new Error("YouTube returned an unsupported subtitle URL");
	return url.toString();
}
export async function boundedJSON(
	response: Response,
	maximum = 40000000,
): Promise<unknown> {
	if (!response.ok) throw new Error(`Subtitle request failed (HTTP ${response.status})`);
	if (!response.body) throw new Error("The subtitle response was empty");
	let size = 0;
	const chunks: Uint8Array[] = [];
	for await (const chunk of response.body) {
		size += chunk.byteLength;
		if (size > maximum) throw new Error("Subtitle response exceeds its size limit");
		chunks.push(chunk);
	}
	const text = Buffer.concat(chunks).toString("utf8");
	return JSON.parse(text);
}
export function covers(words: Word[], start: number, end: number): boolean {
	const inside = words.filter((word) => start <= word.s && word.s <= end);
	const minutes = Math.max(0.5, (end - start) / 60);
	return (
		inside.length >= 25 * minutes &&
		Boolean(inside.length) &&
		inside.at(-1)!.s >= start + 0.85 * (end - start)
	);
}
