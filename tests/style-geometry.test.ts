import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { cleanLook } from "../src/shared/templates";
import { tplGeo, tplFit } from "../src/mainview/lib/style-geometry";

const source = readFileSync("tests/fixtures/style-geometry-reference.js", "utf8");
const extract = (name: string) => {
	const start = source.indexOf(`function ${name}(`);
	let depth = 0,
		opened = false;
	for (let i = source.indexOf("{", start); i < source.length; i++) {
		if (source[i] === "{") {
			depth++;
			opened = true;
		}
		if (source[i] === "}" && --depth === 0 && opened) return source.slice(start, i + 1);
	}
	throw new Error(`Missing ${name}`);
};
const reference = runInNewContext(
	`${["campGeo", "tplGeo", "tplDest", "tplFit"].map(extract).join("\n")}; ({tplGeo,tplFit})`,
);
test("browser geometry matches frozen JavaScript for layouts, stacked cams and source crops", () => {
	for (const layout of [
		"crop",
		"zoom",
		"podcast",
		"blur",
		"fit",
		"split",
		"gameplay",
		"left",
		"right",
	]) {
		for (const cam of [
			null,
			{ x: 0, y: 0, w: 100, h: 40 },
			{ x: 0, y: 60, w: 100, h: 40 },
			{ x: 4, y: 4, w: 44, h: 17 },
		]) {
			const look = cleanLook({ layout, cam });
			const actual = tplGeo(look);
			const expected = reference.tplGeo(look);
			expect(actual).toEqual({ ...expected, stack: expected.stack ?? false });
			for (const b of [
				{ x: 0, y: 0, w: 1, h: 1 },
				{ x: 0.2, y: 0.1, w: 0.6, h: 0.8 },
				{ x: 0, y: 0, w: 0.2, h: 0.9 },
			])
				for (const kind of ["cam", "game"])
					expect(tplFit(kind, look, b)).toEqual(reference.tplFit(kind, look, b));
		}
	}
});
