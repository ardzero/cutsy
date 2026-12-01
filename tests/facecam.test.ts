import { expect, test } from "bun:test";
import fixtures from "./fixtures/facecam.json";
import { clean, corner, overlap, groupFaces, faceBox } from "../src/bun/backend/facecam";
test("camera cleanup, location and overlap equal reference fixtures", () => {
	for (const x of fixtures.clean) expect(clean(x.input)).toEqual(x.output);
	for (const x of fixtures.corners)
		expect(corner(x.input[0]!, x.input[1]!, x.input[2]!, x.input[3]!, 1920, 1080)).toBe(
			x.output,
		);
	for (const x of fixtures.overlap) expect(overlap(x.a, x.box)).toBe(x.output);
});
test("persistent faces group together and whole-camera shots are excluded", () => {
	const groups = groupFaces([
		[[100, 100, 40, 40]],
		[[101, 100, 42, 42]],
		[[99, 100, 40, 40]],
	]);
	expect(groups).toHaveLength(1);
	expect(faceBox(groups![0]!).w).toBeGreaterThan(0.1);
	expect(groupFaces([[[0, 0, 500, 500]], [[0, 0, 500, 500]]])).toBeNull();
});

import { peaks, localBoxes } from "../src/bun/backend/camera-borders";
test("border peaks and measured rectangle scoring equal reference", () => {
	for (const x of fixtures.peaks) expect(peaks(x.profile, 40)).toEqual(x.output);
	const still = Array(320 * 180).fill(20) as number[],
		light = Array(320 * 180).fill(100) as number[];
	for (let y = 0; y < 60; y++) for (let x = 0; x < 80; x++) still[y * 320 + x] = 2;
	const boxes = localBoxes(
		fixtures.local.vertical as [number, number][],
		fixtures.local.horizontal as [number, number][],
		still,
		light,
	);
	expect(boxes).toEqual(fixtures.local.output);
});

import { parseCameraAnswer } from "../src/bun/backend/camera-ai";
test("AI camera answer parsing equals frozen reference", () => {
	for (const x of fixtures.answers) expect(parseCameraAnswer(x.input)).toEqual(x.output);
});
