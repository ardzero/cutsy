import { test, expect } from "bun:test";
import { resolve } from "node:path";
import fixture from "./fixtures/render-templates.json";
import { cleanLook, type Caption, type Heading } from "../src/shared/templates";
import { buildASS } from "../src/bun/backend/render-ass";
import { geometry, videoFilter } from "../src/bun/backend/render-layout";
for (const [i, c] of fixture.clean.entries())
	test(`Python template normalization ${i}`, () =>
		expect(cleanLook(c.input)).toEqual(c.output));
for (const c of fixture.filters)
	test(`Python filter ${c.layout} ${c.width}`, () => {
		expect(geometry(c.width, c.height, c.layout)).toEqual(c.geometry);
		expect(videoFilter(c.geometry.layout, c.geometry.fg)).toBe(c.output);
	});
for (const c of fixture.ass)
	test(`Python ASS ${c.id}`, () =>
		expect(
			buildASS(
				{ ...c.input, cap: c.input.cap as Caption, heading: c.input.heading as Heading },
				resolve("assets/fonts"),
			),
		).toBe(c.output));

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { Store } from "../src/bun/backend/store";
import { Templates } from "../src/bun/backend/templates";
test("template migration, independent duplication and default deletion persist", () => {
	const path = mkdtempSync(`${tmpdir()}/cutsy-template-`),
		store = new Store(path);
	try {
		store.saveEntity({
			id: "old",
			kind: "template",
			name: "Old",
			data: { preset: "clean", fontSize: 90, color: "#abcdef", captions: false },
			updatedAt: 1,
		});
		const templates = new Templates(store);
		expect(templates.get("old")!.look.cap).toMatchObject({
			size: 90,
			color: "ABCDEF",
			show: false,
			upper: false,
		});
		const copy = templates.duplicate("b-box");
		templates.setDefault(copy.id);
		const saved = structuredClone(copy.look);
		templates.edit(copy.id, {
			name: "<New>\n name",
			look: cleanLook({ cap: { size: 190 } }),
		});
		expect(saved.cap.anim).toBe("box");
		expect(templates.get("b-box")!.look.cap.anim).toBe("box");
		expect(templates.get(copy.id)!.name).toBe("New name");
		expect(new Templates(store).defaultId()).toBe(copy.id);
		templates.drop(copy.id);
		expect(templates.defaultId()).toBe("b-bounce");
		expect(() => templates.edit("b-box", {})).toThrow("No such template");
		expect(() => templates.drop("b-box")).toThrow("No such template");
	} finally {
		store.close();
		rmSync(path, { recursive: true, force: true });
	}
});

import { camPlan, camFilter, neededHeight } from "../src/bun/backend/render-layout";
for (const c of fixture.cam)
	test(`Python supplied camera ${c.dst.w}`, () => {
		expect(camPlan(c.dst, c.src, 1920, 1080)).toEqual(c.plan);
		expect(camFilter(c.plan, "blur", 608)).toBe(c.output);
	});
for (const [i, c] of fixture.height.entries())
	test(`Python needed height ${i}`, () =>
		expect(neededHeight(cleanLook(c.look))).toBe(c.output));
