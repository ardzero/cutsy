import { test, expect } from "bun:test";
import { createHash } from "node:crypto";
import fixture from "./fixtures/vision.json";
import { grayFrame, resizeGray, persistentEdges } from "../src/bun/backend/vision";
const hash = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
test("offline OpenCV grayscale, Canny, area and patch resize equal frozen Python", () => {
	const bgr = new Uint8Array(fixture.bgr),
		gray = grayFrame(bgr, 64, 36);
	expect(hash(gray)).toBe(fixture.gray);
	expect(hash(Uint8Array.from(persistentEdges([bgr, bgr], 64, 36)))).toBe(fixture.edges);
	expect(resizeGray(gray, 64, 36, 13, 7)).toEqual(fixture.area);
	expect(resizeGray(gray, 64, 36, 24, 24, { x: 5, y: 4, w: 25, h: 18 }, false)).toEqual(
		fixture.linear,
	);
});
