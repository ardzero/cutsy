import { expect, test } from "bun:test";
import {
	applyProofread,
	needsTranslation,
	spread,
	spreadByLength,
} from "../src/bun/backend/brain/captions";
import { drawable, needsRoman, toRoman } from "../src/bun/backend/brain/roman";
import {
	formatPrompt,
	hookText,
	loudZscore,
	makeLines,
	matchingBlocks,
	phraseWords,
	placeWords,
	snapTimes,
} from "../src/bun/backend/brain/text";
import { detect, gameName, gameTags } from "../src/bun/backend/games";
import {
	apply as applyHashtags,
	make as makeHashtags,
} from "../src/bun/backend/hashtags";
import {
	PCMLevels,
	SpeechFrames,
	finishWords,
	quietChunks,
	readPCM16,
	timedWords,
} from "../src/bun/backend/speech";
import { cleanDescription, cleanHook } from "../src/shared/clip-text";
import { isChannel, pickLinks } from "../src/shared/import-links";

test("Speech PCM framing, quiet chunking, WAV decoding, and word timing", () => {
	const frames = new SpeechFrames();
	const levels = new PCMLevels();
	const pcm = new Uint8Array(32000);
	frames.push(pcm);
	levels.push(pcm);
	expect(frames.result().samples).toBe(16000);
	expect(frames.result().frames).toHaveLength(20);
	expect(levels.result()).toHaveLength(1);

	const silence = Array.from({ length: 600 }, (_, i) => (i === 300 ? 0.001 : 0.2));
	const chunks = quietChunks(silence, 600 * 800);
	expect(chunks.length).toBeGreaterThan(1);
	expect(chunks.at(-1)?.[1]).toBe(600 * 800);

	// Minimal valid 16kHz mono PCM WAV header + 2 samples
	const wav = new ArrayBuffer(48);
	const view = new DataView(wav);
	const writeStr = (off: number, s: string) =>
		[...s].forEach((c, i) => view.setUint8(off + i, c.charCodeAt(0)));
	writeStr(0, "RIFF");
	view.setUint32(4, 40, true);
	writeStr(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, 16000, true);
	view.setUint16(34, 16, true);
	writeStr(36, "data");
	view.setUint32(40, 4, true);
	view.setInt16(44, 1234, true);
	view.setInt16(46, -5678, true);
	expect([...readPCM16(wav)]).toEqual([1234, -5678]);

	const words = finishWords(
		timedWords(["▁Hello", ",", "▁world", "!"], [0.1, 0.2, 0.5, 0.7], 10, 12),
	);
	expect(words.map((w) => w.w)).toEqual(["Hello,", "world!"]);
	expect(words[0]!.s).toBe(10.1);
});

test("Brain text signals, alignment, proofreading, translation spread, and romanization", () => {
	expect(formatPrompt("Hi {name} {n:.1f}", { name: "Ard", n: 3.14 })).toBe("Hi Ard 3.1");
	expect(loudZscore([-30, -30, -30, -30, -5]).at(-1)!).toBeGreaterThan(1.5);

	const words = [
		{ w: "First", s: 0, e: 0.4 },
		{ w: "line", s: 0.5, e: 0.9 },
		{ w: "ends.", s: 1.0, e: 1.4 },
		{ w: "Next", s: 3.0, e: 3.4 },
		{ w: "line", s: 3.5, e: 3.9 },
	];
	const lines = makeLines(words);
	expect(lines).toHaveLength(2);
	const [s, e] = snapTimes({ start: 0.2, end: 4.0 }, lines, words, 3, 20, 10);
	expect(s).toBeGreaterThanOrEqual(0);
	expect(e).toBeGreaterThan(s);

	expect(matchingBlocks(["a", "b", "c"], ["x", "a", "b", "y"])[0]).toEqual({
		a: 0,
		b: 1,
		size: 2,
	});
	const aligned = placeWords(
		phraseWords([{ text: "First line ends.", start: 0, end: 2 }], 5),
		words,
		0,
		5,
	);
	expect(aligned[0]!.s).toBe(0);

	const fixed = applyProofread(
		[
			{ w: "ten", s: 0, e: 0.5 },
			{ w: "wins", s: 0.5, e: 1.0 },
		],
		["10", "wins!"],
	);
	expect(fixed.map((w) => w.w)).toEqual(["10", "wins!"]);

	expect(needsTranslation("en")).toBe(false);
	expect(needsTranslation("ja")).toBe(true);
	expect(spread("one two", 1, 3)).toHaveLength(2);
	expect(spreadByLength("short longerword", 0, 2)).toHaveLength(2);

	expect(needsRoman("नमस्ते")).toBe(true);
	expect(drawable(toRoman("नमस्ते"))).toBe(true);
	expect(hookText("ALL CAPS MOMENT 🔥")).toMatch(/^All caps moment/);
});

test("Games, hashtags, clip text cleaning, and shared link parsing", () => {
	const [game, tags] = detect("Insane Valorant ranked clutch!");
	expect(game).toBe("Valorant");
	expect(tags.length).toBeGreaterThan(0);
	expect(gameName("gta 5")).toBe("Grand Theft Auto V");
	expect(gameTags("Valorant")).toEqual(tags);

	const generated = makeHashtags(
		"clutch play clutch",
		"Valorant 2",
		"ShroudTV",
		"Valorant",
		"clutch",
	);
	expect(generated.length).toBeGreaterThanOrEqual(3);
	const clip = applyHashtags({ start: 0, end: 5, description: "Nice shot" }, [
		{ w: "clutch", s: 1 },
	]);
	expect(clip.description).toContain("#");

	expect(cleanHook("  hello\u0000world  ")).toBe("hello world");
	expect(cleanDescription("line1  \r\nline2")).toBe("line1\nline2");
	expect(
		pickLinks("watch https://youtu.be/dQw4w9WgXcQ and https://youtu.be/dQw4w9WgXcQ"),
	).toEqual(["https://youtu.be/dQw4w9WgXcQ"]);
	expect(isChannel("https://www.twitch.tv/shroud")).toBe(true);
	expect(isChannel("https://www.twitch.tv/videos/123456789")).toBe(false);
});
