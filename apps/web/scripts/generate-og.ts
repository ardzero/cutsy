// Photographs the landing page hero, with the live demo, into public/ogImage.webp at 2x.
// Usage: bun run generate:og [--base http://localhost:4322]
// Start `bun run dev --background` first.
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import sharp from "sharp";

const { values } = parseArgs({
	args: Bun.argv.slice(2),
	options: { base: { type: "string", default: "http://localhost:4321" } },
});

// Keeps the headline and the app window, and drops everything that only makes sense on the page.
const OG_STYLES = `
	astro-dev-toolbar, header, footer, .hero-blur, .hero-strip, .hero-copy > :not(h1) {
		display: none !important;
	}
	html { scrollbar-gutter: auto !important; }
	body { overflow: hidden; }
	.hero-glow { height: 1000px !important; }
	.hero-copy { padding-top: 44px !important; }
	.hero h1 { font-size: 92px !important; }
	.hero-copy + div { margin-top: 34px !important; }
	.hero-frame { max-width: 1010px !important; }
`;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
	viewport: { width: 1200, height: 630 },
	deviceScaleFactor: 2,
	// Shows the reveal targets right away instead of mid-animation.
	reducedMotion: "reduce",
});
await page.goto(values.base, { waitUntil: "networkidle" });
await page.addStyleTag({ content: OG_STYLES });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
const png = await page.screenshot();
await browser.close();

const out = join(import.meta.dirname, "../public/ogImage.webp");
const { width, height, size } = await sharp(png).webp({ quality: 90 }).toFile(out);
console.log(`Wrote public/ogImage.webp (${width}x${height}, ${Math.round(size / 1024)} KB)`);
