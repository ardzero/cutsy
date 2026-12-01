import { CreatorSignals } from "./creator-signals";
import { Jobs } from "./jobs";
import { getFont } from "./render-ass";
import { neededHeight } from "./render-layout";
import { join } from "node:path";
import { FONTS, ANIMS, LAYOUT_NAMES } from "../../shared/templates";
import { randomBytes } from "node:crypto";
import {
	BUILTIN_TEMPLATES,
	cleanLook,
	cleanTemplateName,
	legacyLook,
	type Look,
} from "../../shared/templates";
import type { Store } from "./store";
import type { Entity } from "../../shared/model";

export class Templates {
	constructor(readonly store: Store) {
		this.migrate();
	}
	migrate() {
		for (const entity of this.store.entities("template")) {
			if (entity.data.look) continue;
			const d = entity.data;
			const look = legacyLook(String(d.preset || "bounce"), String(d.layout || "blur"));
			// Existing Cutsy styles used pixel sizes and explicit colours, retain those choices.
			if (typeof d.fontSize === "number") look.cap.size = d.fontSize;
			if (typeof d.font === "string" && d.font !== "Poppins") look.cap.font = d.font;
			if (typeof d.color === "string") look.cap.color = d.color;
			if (typeof d.highlight === "string") look.cap.hi = d.highlight;
			if (typeof d.captionY === "number") look.cap.y = d.captionY;
			if (typeof d.captions === "boolean") look.cap.show = d.captions;
			if (typeof d.hook === "boolean") look.hook.show = d.hook;
			this.store.saveEntity({ ...entity, data: { ...d, look: cleanLook(look) } });
		}
	}
	get(id: string) {
		const builtin = BUILTIN_TEMPLATES.find((t) => t.id === id);
		if (builtin) return structuredClone(builtin);
		const own = this.store.entity(id);
		return own?.kind === "template"
			? { id: own.id, name: own.name, look: cleanLook(own.data.look), builtin: false }
			: undefined;
	}
	label(id: string) {
		return this.get(id)?.name || "";
	}
	defaultId() {
		const id = this.store.get<string>("templateDefault", "b-bounce");
		return this.get(id) ? id : "b-bounce";
	}
	all() {
		const fontFolder = join(this.store.root, "fonts");
		const em: Record<string, number> = {},
			hk: Record<string, number> = {};
		for (const name of Object.keys(FONTS)) {
			try {
				const f = getFont(name, fontFolder),
					base = getFont("Poppins ExtraBold", fontFolder);
				em[name] = Math.round(f.em(1) * 10000) / 10000;
				hk[name] =
					Math.round(
						(base.cap / (base.asc + base.desc) / (f.cap / (f.asc + f.desc))) * 10000,
					) / 10000;
			} catch {
				/* Tools have not installed bundled fonts yet. */
			}
		}
		const withQuality = <T extends { look: Look }>(t: T) => ({
			...t,
			hq: neededHeight(t.look) > 1080,
		});
		return {
			builtin: structuredClone(BUILTIN_TEMPLATES).map(withQuality),
			own: this.store.entities("template").map((t) => withQuality(this.get(t.id)!)),
			default: this.defaultId(),
			fonts: FONTS,
			anims: ANIMS,
			layouts: LAYOUT_NAMES,
			em,
			hk,
		};
	}

	pick(id?: string | null, creator?: { template?: string }) {
		return (
			this.get(id || "") ||
			this.get(creator?.template || "") ||
			this.get(this.defaultId())!
		);
	}
	add(name: unknown, look: unknown, makeDefault = false) {
		if (this.store.entities("template").length >= 30)
			throw new Error("You can keep up to 30 styles. Delete one to make room.");
		const entity: Entity = {
			id: `t-${randomBytes(4).toString("hex")}`,
			kind: "template",
			name: cleanTemplateName(name) || "My style",
			data: { look: cleanLook(look) },
			updatedAt: Date.now(),
		};
		this.store.saveEntity(entity);
		if (makeDefault) this.setDefault(entity.id);
		return this.get(entity.id)!;
	}
	edit(id: string, data: { name?: string; look?: Look }) {
		const entity = this.store.entity(id);
		if (entity?.kind !== "template") throw new Error("No such template");
		if (data.name !== undefined)
			entity.name = cleanTemplateName(data.name) || entity.name;
		if (data.look !== undefined) entity.data.look = cleanLook(data.look);
		entity.updatedAt = Date.now();
		this.store.saveEntity(entity);
		this.restyle();
		return this.get(id)!;
	}
	duplicate(id: string, name?: string) {
		const t = this.get(id);
		if (!t) throw new Error("No such template");
		return this.add(name || `${t.name} copy`, t.look);
	}
	drop(id: string) {
		if (this.store.entity(id)?.kind !== "template") throw new Error("No such template");
		this.store.db.query("DELETE FROM entities WHERE id=?").run(id);
		if (this.store.get("templateDefault", "b-bounce") === id)
			this.store.set("templateDefault", "b-bounce");
		this.restyle();
	}
	setDefault(id: string) {
		if (!this.get(id)) throw new Error("No such template");
		this.store.set("templateDefault", id);
		this.restyle();
	}
	private restyle() {
		new Jobs(this.store, this).restyle();
		const signals = new CreatorSignals(this.store);
		for (const creator of this.store.entities("creator")) signals.publish(creator.id);
	}
	forLegacy(style: string, layout: string) {
		const preset = ["bounce", "clean", "hype"].includes(style) ? style : "bounce";
		const look = legacyLook(preset, layout);
		if (look.layout === "blur") return `b-${preset}`;
		if (preset === "hype" && layout === "crop") return "b-full";
		const same = this.all().own.find(
			(t) => JSON.stringify(t.look) === JSON.stringify(look),
		);
		if (same) return same.id;
		if (this.all().own.length >= 30) return `b-${preset}`;
		return this.add(`${preset} · ${layout}`, look).id;
	}
}
