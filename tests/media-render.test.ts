import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AdPlaylist, isTwitch, parse as parsePlaylist } from "../src/bun/backend/adskip";
import {
	clean as cleanCam,
	corner,
	faceBox,
	groupFaces,
	parseCameraAnswer,
} from "../src/bun/backend/camera";
import {
	bucketMotion,
	rejectStatic,
	staticRanges,
	validateSourceUrl,
} from "../src/bun/backend/media";
import {
	YoutubeRoutes,
	captionWords,
	covers,
	findOffset,
	publicAddress,
	selectEnglishTrack,
	selectSpokenTrack,
} from "../src/bun/backend/media/helpers";
import { buildASS, cleanASS, getFont, splitHook } from "../src/bun/backend/render-ass";
import {
	camFilter,
	camPlan,
	geometry,
	logoFilter,
	neededHeight,
	videoFilter,
} from "../src/bun/backend/render-layout";
import {
	build as buildSplit,
	capPlaces,
	cuts,
	graph as splitGraph,
	layoutOf,
} from "../src/bun/backend/split";
import { Store } from "../src/bun/backend/store";
import { Templates } from "../src/bun/backend/templates";
import { grayFrame, persistentEdges, resizeGray } from "../src/bun/backend/vision";
import { legacyLook } from "../src/shared/templates";

test("Media URL validation, YouTube captions, routes backoff, and audio offset", async () => {
	expect(validateSourceUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toContain(
		"youtube.com",
	);
	expect(() => validateSourceUrl("http://evil.example/video")).toThrow();
	expect(publicAddress("8.8.8.8")).toBe(true);
	expect(publicAddress("127.0.0.1")).toBe(false);
	expect(publicAddress("192.168.1.5")).toBe(false);

	const words = captionWords({
		events: [
			{
				tStartMs: 1000,
				dDurationMs: 1000,
				segs: [
					{ utf8: "Hello", tOffsetMs: 0 },
					{ utf8: " world", tOffsetMs: 400 },
				],
			},
		],
	});
	expect(words.map((w) => w.w)).toEqual(["Hello", "world"]);
	expect(covers(words, 0, 10)).toBe(false);

	const meta = {
		language: "en",
		automatic_captions: { "en-orig": [{ ext: "json3", url: "https://youtube.com/a" }] },
		subtitles: { en: [{ ext: "json3", url: "https://youtube.com/en" }] },
	};
	expect(selectSpokenTrack(meta)?.language).toBe("en");
	expect(selectEnglishTrack(meta)).toBe("https://youtube.com/en");

	const routes = new YoutubeRoutes([], Date.now, async () => {});
	let calls = 0;
	const ok = await routes.run(
		"https://www.youtube.com/watch?v=12345678901",
		async (args) => {
			calls++;
			if (!args.length) throw new Error("Sign in to confirm you're not a bot");
			return "ok";
		},
	);
	expect(ok).toBe("ok");
	expect(calls).toBe(2);

	const full = new Int16Array(16000 * 6);
	for (let i = 0; i < 16000; i++)
		full[16000 * 2 + i] = Math.round(Math.sin(i * 0.1) * 5000);
	const needle = full.slice(16000 * 2, 16000 * 3);
	expect(Math.abs(findOffset(full, needle, 2.2, 3) - 2)).toBeLessThan(0.05);
});

test("AdPlaylist strips Twitch stitched ads and static motion filter rejects still spans", () => {
	expect(isTwitch("https://video-weaver.jtvnw.net.ttvnw.net/v1/playlist/a.m3u8")).toBe(
		true,
	);
	expect(isTwitch("https://example.com/a.m3u8")).toBe(false);

	const m3u8 = [
		"#EXTM3U",
		"#EXT-X-TARGETDURATION:2",
		"#EXTINF:2.0,live",
		"seg1.ts",
		"#EXTINF:2.0,Amazon ad",
		"ad1.ts",
		"#EXTINF:2.0,live",
		"seg2.ts",
	].join("\n");
	const parsed = parsePlaylist(m3u8, "https://cdn.ttvnw.net/live.m3u8");
	expect(parsed.segments.map((s) => s.ad)).toEqual([false, true, false]);

	const relay = new AdPlaylist();
	const out = relay.relay("https://cdn.ttvnw.net/live.m3u8", m3u8);
	expect(out).toContain("seg1.ts");
	expect(out).not.toContain("ad1.ts");
	expect(out).toContain("#EXT-X-DISCONTINUITY");

	const pairs = bucketMotion([
		[0, 10],
		[1, 0.1],
		[3, 0.1],
		[5, 0.1],
		[7, 0.1],
		[9, 5],
	]);
	const ranges = staticRanges(pairs);
	expect(ranges).toEqual([[0, 8]]);
	expect(rejectStatic(0, 8, ranges)).toBe(true);
	expect(rejectStatic(8, 16, ranges)).toBe(false);
});

test("Renderer layout, fontkit width cache, ASS output, vision, camera, split, and templates", () => {
	const font = getFont("Poppins ExtraBold", "assets/fonts");
	const w1 = font.width("Hello world", 120);
	const w2 = font.width("Hello world", 120);
	expect(w1).toBeGreaterThan(100);
	expect(w2).toBe(w1);
	expect(cleanASS("Hi {\\b1}there\nnow")).toBe("Hi b1there now");
	expect(splitHook("Crazy moment 🔥")).toEqual(["Crazy moment", ["🔥"]]);

	const look = legacyLook("bounce", "blur");
	const ass = buildASS(
		{
			words: [
				{ w: "Big", s: 0.1, e: 0.4 },
				{ w: "clutch!", s: 0.5, e: 1.0 },
			],
			start: 0,
			end: 2,
			hook: "Wait for it",
			cap: look.cap,
			heading: look.hook,
			hookY: 300,
			capY: 1380,
		},
		"assets/fonts",
	);
	expect(ass).toContain("[Events]");
	expect(ass).toContain("Wait for it");

	const geo = geometry(1920, 1080, "blur");
	expect(videoFilter(geo.layout, geo.fg)).toContain("boxblur");
	const plan = camPlan(
		{ x: 0, y: 0, w: 100, h: 40 },
		{ x: 0.7, y: 0.1, w: 0.25, h: 0.3 },
		1920,
		1080,
	);
	expect(plan?.stack).toBe(true);
	expect(camFilter(plan!, "crop", 1920)).toContain("overlay=");
	expect(neededHeight(look)).toBe(1080);
	expect(logoFilter({ path: "brand.png", pos: "tr", size: "s" }, 1).at).toBe("W-w-44:56");

	// Pure-TS vision: grayscale, resize, and persistent edges
	const bgr = new Uint8Array(8 * 8 * 3);
	for (let y = 0; y < 8; y++)
		for (let x = 4; x < 8; x++) {
			const off = (y * 8 + x) * 3;
			bgr[off] = bgr[off + 1] = bgr[off + 2] = 255;
		}
	const gray = grayFrame(bgr, 8, 8);
	expect(gray[0]).toBe(0);
	expect(gray[7]).toBe(255);
	expect(resizeGray(gray, 8, 8, 2, 2)).toEqual([0, 255, 0, 255]);
	const edges = persistentEdges([bgr, bgr], 8, 8);
	expect(edges[3 * 8 + 4]).toBe(1);

	// Camera & split helpers
	expect(corner(0, 0, 100, 100, 1280, 720)).toBe("top-left");
	expect(cleanCam({ x: -0.1, y: 0, w: 0.5, h: 0.5 }).x).toBe(0);
	expect(parseCameraAnswer({ found: true, box_2d: [0, 500, 500, 1000] }).box).toEqual([
		640, 0, 1280, 360,
	]);
	const groups = groupFaces([
		[[100, 100, 80, 80]],
		[[102, 101, 80, 80]],
		[[99, 100, 80, 80]],
	]);
	expect(groups?.length).toBe(1);
	expect(faceBox(groups![0]!).w).toBeGreaterThan(0);

	expect(cuts([1, 1, 1, 40, 1, 1])).toEqual([3]);
	expect(layoutOf([[300, 200, 120, 120]], 1280, 720).mode).toBe("full");
	const split = buildSplit(
		[0, 0, 0, 0],
		[{ frame: 0, faces: [[300, 200, 120, 120]], patches: [[10]] }],
		1280,
		720,
		480,
		30,
	);
	expect(splitGraph(split)).toContain("[v0];");
	expect(capPlaces(split).length).toBe(split.segments.length);

	const root = mkdtempSync(join(tmpdir(), "cutsy-tpl-"));
	const store = new Store(root);
	try {
		const templates = new Templates(store);
		const added = templates.add("My look", look, true);
		expect(templates.all().default).toBe(added.id);
		const dup = templates.duplicate(added.id, "Copy");
		expect(dup.name).toBe("Copy");
		templates.drop(dup.id);
		expect(templates.get(dup.id)).toBeUndefined();
	} finally {
		store.close();
		rmSync(root, { recursive: true, force: true });
	}
});
