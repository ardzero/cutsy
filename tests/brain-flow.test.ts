import { test, expect } from "bun:test";
import upstream from "./fixtures/brain-windows.json";
import { findClips, cleanCaptions, NoAI } from "../src/bun/backend/brain";
import { optionsSchema, type Word } from "../src/shared/model";
import type { AIClient } from "../src/bun/backend/ai";
import { PCMLevels } from "../src/bun/backend/brain/levels";

const words: Word[] = Array.from({ length: 1051 }, (_, i) => ({
	w: i % 5 === 4 ? "done." : "word",
	s: i * 2,
	e: i * 2 + 1,
}));
const options = optionsSchema.parse({
	game: "gta 6",
	focus: "show {great} <plays>",
	maxClips: 6,
});
const pick = (start: number, end: number) => ({
	start,
	end,
	score: 120,
	hook: "HE DID WHAT 😂🔥",
	title: "A clutch",
	description: "A moment",
	hashtags: [],
	category: "FUNNY",
});
test("35-minute picker crosses overlapping windows and survives a failed middle window", async () => {
	const prompts: string[] = [];
	const fake = {
		async generate(prompt: string) {
			prompts.push(prompt);
			if (prompts.length === 2) throw new Error("fixture provider unavailable");
			return prompts.length === 1
				? [pick(100, 121), { start: "bad", score: 1000 }, null]
				: [pick(1700, 1721)];
		},
	} as unknown as AIClient;
	const notes: string[] = [];
	const db = Array.from({ length: 2102 }, (_, i) => (i >= 100 && i <= 110 ? 0 : -50));
	const result = await findClips(
		fake,
		words,
		2102,
		"Fixture title",
		options,
		new AbortController().signal,
		"fixture",
		{ loudness: db, uploader: "Fixture channel", onNote: (note) => notes.push(note) },
	);
	expect(prompts.length).toBe(3);
	expect(prompts[0]).toContain("Pick up to 4 moments");
	expect(prompts[0]).toContain("(LOUD)");
	expect(prompts[0]).toContain("Channel: Fixture channel");
	expect(prompts[0]).toContain("show (great) ‹plays>");
	expect(prompts[0]).toContain("Grand Theft Auto VI");
	expect(result).toEqual(upstream.clips);
	expect(prompts).toEqual(upstream.prompts);
	expect(result).toHaveLength(2);
	expect(result[0]?.score).toBe(100);
	expect(result[0]?.hashtags).toContain("GTA6");
	expect(result[1]!.start).toBeGreaterThan(1600);
	expect(notes.at(-1)).toContain("Part of the video was skipped");
});
test("all-window failures raise NoAI and cancellation is never skipped", async () => {
	const fake = {
		async generate() {
			throw new Error("fixture unavailable");
		},
	} as unknown as AIClient;
	await expect(
		findClips(
			fake,
			words,
			2102,
			"Fixture",
			options,
			new AbortController().signal,
			"fixture",
		),
	).rejects.toBeInstanceOf(NoAI);
	const controller = new AbortController();
	const aborting = {
		async generate() {
			controller.abort();
			throw new DOMException("Cancelled", "AbortError");
		},
	} as unknown as AIClient;
	await expect(
		findClips(aborting, words, 2102, "Fixture", options, controller.signal, "fixture"),
	).rejects.toMatchObject({ name: "AbortError" });
});
test("empty and under-three-line windows never call AI; force and Arabic notes match upstream", async () => {
	let calls = 0;
	const fake = {
		async generate(prompt: string) {
			calls++;
			expect(prompt).toContain("Never return [].");
			expect(prompt).toContain("The transcript is in Arabic letters.");
			return [];
		},
	} as unknown as AIClient;
	const notes: string[] = [];
	await findClips(
		fake,
		[],
		30,
		"Fixture",
		options,
		new AbortController().signal,
		"fixture",
		{ onNote: (note) => notes.push(note) },
	);
	expect(notes).toEqual(["No speech found."]);
	await findClips(
		fake,
		words.slice(0, 2),
		5,
		"Fixture",
		options,
		new AbortController().signal,
		"fixture",
	);
	expect(calls).toBe(0);
	const arabic = words.slice(0, 60).map((word) => ({ ...word, w: "مرحبا بالعالم." }));
	await findClips(
		fake,
		arabic,
		120,
		"Fixture",
		optionsSchema.parse({ force: true }),
		new AbortController().signal,
		"fixture",
	);
	expect(calls).toBe(1);
});
test("caption cleanup preserves spoken links, names and words while applying safe spelling", async () => {
	const input = [
		{ w: "@someone", s: 0, e: 1 },
		{ w: "https://example.com", s: 1, e: 2 },
		{ w: "hello", s: 2, e: 3 },
	];
	const fake = {
		async generate() {
			return ["@someone", "https://example.com", "unrelated rewrite"];
		},
	} as unknown as AIClient;
	expect(
		await cleanCaptions(fake, input, "Fixture", new AbortController().signal, "fixture"),
	).toEqual(input);
	const hindi = [
		{ w: "क्या", s: 0, e: 1 },
		{ w: "है", s: 1, e: 2 },
		{ w: "चूना", s: 2, e: 3 },
	];
	const wrong = {
		async generate() {
			return ["what", "is", "lime"];
		},
	} as unknown as AIClient;
	expect(
		(
			await cleanCaptions(
				wrong,
				hindi,
				"Fixture",
				new AbortController().signal,
				"fixture",
				"hi",
			)
		).map((word) => word.w),
	).toEqual(["kya", "hai", "chuna"]);
	const unavailable = {
		async generate() {
			throw new Error("offline");
		},
	} as unknown as AIClient;
	expect(
		(
			await cleanCaptions(unavailable, hindi, "", new AbortController().signal, "fixture")
		).map((word) => word.w),
	).toEqual(["kya", "hai", "chuna"]);
});
test("RMS stream handles byte boundaries and discards the partial final second", () => {
	const data = new Uint8Array(64003);
	for (let i = 0; i + 1 < data.length; i += 2) {
		data[i] = 0;
		data[i + 1] = 64;
	}
	const levels = new PCMLevels();
	levels.push(data.slice(0, 3));
	levels.push(data.slice(3, 20001));
	levels.push(data.slice(20001));
	expect(levels.result()).toHaveLength(2);
	for (const db of levels.result()) expect(db).toBeCloseTo(-6.0205999, 5);
	expect(new PCMLevels().result()).toEqual([0]);
});

test("snap and prompt times retain reference decimal tie rounding", async () => {
	const { snapTimes } = await import("../src/bun/backend/brain/signals");
	const { roundDecimal } = await import("../src/bun/backend/brain/round");
	expect(roundDecimal(2.675)).toBe(2.67);
	expect(roundDecimal(1.125)).toBe(1.12);
	expect(roundDecimal(1.25, 1)).toBe(1.2);
	expect(snapTimes({ start: 1.275, end: 10 }, [], [], 5, 15, 30)).toEqual([1.12, 10.35]);
});
