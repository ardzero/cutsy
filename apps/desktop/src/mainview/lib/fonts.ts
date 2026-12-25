/// <reference types="vite/client" />
import { FONTS } from "../../shared/templates";

/* Caption fonts, loaded once so style previews use the same letters as rendered clips. */
const fontFiles = import.meta.glob("../../../assets/fonts/*.ttf", {
	query: "?url",
	import: "default",
	eager: true,
}) as Record<string, string>;

export const captionFontsReady = Promise.all(
	Object.entries(FONTS).map(async ([name, file]) => {
		const url = fontFiles[`../../../assets/fonts/${file}`];
		if (!url || typeof FontFace === "undefined") return;
		const face = new FontFace(`pcf ${name}`, `url(${url})`);
		document.fonts.add(await face.load());
	}),
);
void captionFontsReady.catch(() => {});

export const captionFont = (name: string) => `"pcf ${name}", Sora, sans-serif`;
