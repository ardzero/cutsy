import { test, expect } from "bun:test";
import { validateSourceUrl } from "../src/bun/backend/media";
import { timedWords } from "../src/bun/backend/speech";
import { assText, captionsASS } from "../src/bun/backend/render";
import { captionLines, snapPick } from "../src/bun/backend/brain";
import { optionsSchema, type Clip } from "../src/shared/model";
test("import permits only intended platform HTTPS hosts", () => {
	expect(validateSourceUrl("https://www.youtube.com/watch?v=abc")).toContain(
		"youtube.com",
	);
	for (const url of [
		"http://kick.com/a",
		"https://youtube.com.attacker.example/v",
		"file:///etc/passwd",
		"https://127.0.0.1/a",
		"https://user:password@twitch.tv/a",
	])
		expect(() => validateSourceUrl(url)).toThrow();
});
test("speech tokens become timed words with punctuation and chunk offsets", () => {
	expect(
		timedWords(["▁Hello", ",", "▁wor", "ld", "!"], [0, 0.1, 0.2, 0.3, 0.4], 30, 31),
	).toEqual([
		{ w: "Hello,", s: 30, e: 30.22 },
		{ w: "world!", s: 30.2, e: 30.52 },
	]);
	expect(() => timedWords(["a"], [], 0, 1)).toThrow();
});
test("ASS text cannot inject overrides or break event lines", () => {
	expect(assText("{\\pos(0,0)}\nhello")).toBe("｛＼pos(0,0)｝ hello");
});
test("captions use source timestamps relative to clip and preserve revisions", () => {
	const clip = {
		id: "c",
		jobId: "j",
		start: 30,
		end: 35,
		score: 50,
		category: "other",
		hook: "Hook",
		title: "Title",
		description: "",
		hashtags: [],
		highlight_words: [],
		reason: "",
		words: [{ w: "hello", s: 31, e: 31.5 }],
		style: optionsSchema.parse({}).style,
		state: "queued",
		revision: 2,
		renderedRevision: 1,
		file: null,
		error: null,
	} satisfies Clip;
	expect(captionsASS(clip)).toContain("0:00:01.00");
	expect(captionsASS(clip)).toContain("hello");
});
test("sentence grouping and clip snap stay within video duration", () => {
	const words = [
		{ w: "Hello", s: 0, e: 1 },
		{ w: "world.", s: 1, e: 2 },
		{ w: "More", s: 5, e: 6 },
	];
	expect(captionLines(words)).toHaveLength(2);
	const pick = {
		start: 0,
		end: 200,
		score: 80,
		category: "other" as const,
		hook: "h",
		title: "t",
		description: "",
		hashtags: [],
		highlight_words: [],
		reason: "",
	};
	const snapped = snapPick(
		pick,
		words,
		optionsSchema.parse({ minLength: 5, maxLength: 10 }),
		6,
	);
	expect(snapped === null || snapped.end <= 6).toBe(true);
});
