import { test, expect } from "bun:test";
import { validateSourceUrl } from "../src/bun/backend/media";
import { timedWords } from "../src/bun/backend/speech";
import { assText, captionsASS, wordsInRange } from "../src/bun/backend/render";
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
	expect(assText("{\\pos(0,0)}\nhello")).toBe("pos(0,0) hello");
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
	expect(captionsASS(clip)).toContain("HELLO");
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

test("probe rotates display dimensions and rejects unusable imports", async () => {
	const { Media } = await import("../src/bun/backend/media");
	const tools = { path: () => "fixture-probe" } as never;
	const probe = (streams: unknown[]) =>
		new Media(tools, (async () => ({
			stdout: JSON.stringify({ streams, format: { duration: "2" } }),
		})) as never).probe("fixture");
	const video = {
		codec_type: "video",
		width: 1920,
		height: 1080,
		side_data_list: [{ rotation: -90 }],
	};
	expect(await probe([video, { codec_type: "audio" }])).toEqual({
		width: 1080,
		height: 1920,
		duration: 2,
	});
	await expect(probe([video])).rejects.toThrow("no audio track");
	await expect(
		probe([{ ...video, width: 10000 }, { codec_type: "audio" }]),
	).rejects.toThrow("resolution");
});

test("download selection never returns logs or intermediate files", async () => {
	const { mkdtempSync, rmSync } = await import("node:fs");
	const { biggest } = await import("../src/bun/backend/media");
	const folder = mkdtempSync("/tmp/cutsy-download-selection-");
	try {
		await Bun.write(`${folder}/source.log`, "large log");
		await Bun.write(`${folder}/source.part.mp4`, "partial");
		expect(() => biggest(folder, "source")).toThrow("without a video");
		await Bun.write(`${folder}/source.mp4`, "video");
		expect(biggest(folder, "source")).toBe(`${folder}/source.mp4`);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test("preview rejects playlist metadata and cached preview honors cancellation", async () => {
	const { Media } = await import("../src/bun/backend/media");
	const media = new Media(
		{ path: () => "fixture" } as never,
		(async () => ({
			stdout: JSON.stringify({ _type: "playlist", title: "A channel" }),
		})) as never,
	);
	await expect(media.preview("https://kick.com/example")).rejects.toThrow(
		"channel or playlist",
	);
	media.oembed = async (url) => ({
		title: "Video",
		uploader: "",
		duration: 1,
		live: false,
		thumbnail: "",
		url,
	});
	await media.preview("https://youtu.be/example");
	const controller = new AbortController();
	controller.abort();
	await expect(
		media.preview("https://youtu.be/example", controller.signal),
	).rejects.toThrow();
});

test("render words clamp to cut and omit starts in the final 50ms", () => {
	const words = [
		{ w: "crossing", s: 4, e: 6 },
		{ w: "late", s: 4.95, e: 6 },
	];
	expect(wordsInRange(words, 0, 5)).toEqual([{ w: "crossing", s: 4, e: 5 }]);
	expect(words[0]!.e).toBe(6);
});

test("recorded link without artwork derives YouTube thumbnail without a request", async () => {
	const { metadataThumbnail } = await import("../src/bun/backend/media");
	expect(
		metadataThumbnail(
			{ title: "Fixture", thumbnail: "" },
			"https://youtu.be/jI25v3pp5aY",
		),
	).toBe("https://i.ytimg.com/vi/jI25v3pp5aY/hqdefault.jpg");
	expect(
		metadataThumbnail(
			{ thumbnails: [{ url: "https://example.com/image.jpg" }] },
			"https://kick.com/example",
		),
	).toBe("https://example.com/image.jpg");
	expect(metadataThumbnail({}, "https://youtube.com/playlist?list=fixture")).toBe("");
});
