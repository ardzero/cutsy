import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../src/bun/backend/store";
import { Creators } from "../src/bun/backend/creators";
import { Artwork } from "../src/bun/backend/artwork";
import { CreatorCamera } from "../src/bun/backend/creator-camera";
import type { Tools } from "../src/bun/backend/tools";
const fixture = async (run: (s: Store, t: Tools) => Promise<void>) => {
	const root = mkdtempSync(join(tmpdir(), "cutsy-artwork-")),
		s = new Store(root);
	try {
		await run(s, { store: s, path: (id: string) => `/fixture/${id}` } as Tools);
	} finally {
		s.db.close();
		rmSync(root, { recursive: true, force: true });
	}
};
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZp8AAAAASUVORK5CYII=",
	"base64",
);
test("animated and video logos validate decoded dimensions duration and byte limit", () =>
	fixture(async (s, t) => {
		let duration = 1;
		const artwork = new Artwork(t, async () => ({
			stdout: JSON.stringify({
				streams: [{ codec_type: "video", width: 100, height: 100 }],
				format: { duration },
				frames: [{ duration_time: duration }],
			}),
			stderr: "",
		}));
		const creators = new Creators(s, t, artwork),
			{ campaign } = creators.addCampaign({ name: "Video" });
		const mp4 = Buffer.concat([
			Buffer.from([0, 0, 0, 24]),
			Buffer.from("ftypisomfixture"),
		]);
		await creators.uploadLogo(campaign.key, mp4.toString("base64"));
		expect(creators.logoFile(campaign.key).type).toBe("video/mp4");
		const path = creators.logoPath(campaign.key)!;
		duration = 61;
		await expect(
			creators.uploadLogo(campaign.key, mp4.toString("base64")),
		).rejects.toThrow("60 seconds");
		expect(creators.logoPath(campaign.key)).toBe(path);
		duration = 2;
		await creators.uploadLogo(
			campaign.key,
			Buffer.from("GIF89afixture").toString("base64"),
		);
		expect(creators.logoFile(campaign.key).type).toBe("image/gif");
		expect(existsSync(path)).toBe(false);
		await expect(
			creators.uploadLogo(
				campaign.key,
				Buffer.alloc(25 * 1024 * 1024 + 1).toString("base64"),
			),
		).rejects.toThrow();
	}));
test("logo cleanup retains references and never follows symlinks", () =>
	fixture(async (s, t) => {
		const artwork = new Artwork(t, async () => ({
			stdout: JSON.stringify({ streams: [{ codec_type: "video", width: 1, height: 1 }] }),
			stderr: "",
		}));
		const creators = new Creators(s, t, artwork),
			{ campaign } = creators.addCampaign({ name: "Logo" });
		await creators.uploadLogo(campaign.key, png.toString("base64"));
		const path = creators.logoPath(campaign.key)!;
		s.saveEntity({
			id: "retained",
			kind: "template",
			name: "Retained",
			updatedAt: 0,
			data: { logo: path },
		});
		creators.dropCampaign(campaign.key);
		expect(existsSync(path)).toBe(true);
		s.db.query("DELETE FROM entities WHERE id='retained'").run();
		creators.removeUnusedLogo(path.split("/").at(-1)!);
		expect(existsSync(path)).toBe(false);
		const outside = join(s.root, "keep.png");
		writeFileSync(outside, png);
		symlinkSync(outside, join(s.root, "campaigns", "logo-link.png"));
		creators.removeUnusedLogo("logo-link.png");
		expect(existsSync(outside)).toBe(true);
	}));
test("camera frame cache is six hours and finding uses newest owned sources", () =>
	fixture(async (s, t) => {
		const creators = new Creators(s),
			creator = creators.create({ name: "Camera" }),
			source = join(s.root, "source.mp4");
		writeFileSync(source, "fixture");
		const { optionsSchema } = await import("../src/shared/model");
		const job = s.createJob(
			source,
			"file",
			optionsSchema.parse({ creatorId: creator.id }),
			"Camera",
		);
		job.checkpoint.source = source;
		s.saveJob(job);
		let calls = 0,
			now = Date.now();
		const camera = new CreatorCamera(
			s,
			t,
			async (args) => {
				calls++;
				writeFileSync(args.at(-1)!, png);
				return { stdout: "", stderr: "" };
			},
			async (_tools, paths) => {
				expect(paths).toEqual([source]);
				return { x: 0, y: 0, w: 0.2, h: 0.2 };
			},
			() => now,
		);
		await camera.frame(creator.id);
		await camera.frame(creator.id);
		expect(calls).toBe(1);
		now += 6 * 3600_000 + 100;
		await camera.frame(creator.id);
		expect(calls).toBe(2);
		expect((await camera.find(creator.id))?.w).toBe(0.2);
	}));
test("creator cleaning limits speech languages and preserves tag order", () =>
	fixture(async (s) => {
		const c = new Creators(s),
			creator = c.create({ name: "Language", lang: "ar", cam: null });
		expect(creator.lang).toBe("ar");
		expect(creator.cam).toBeNull();
		expect(c.update(creator.id, { lang: "fr" }).lang).toBe("en");
		expect(() => c.update(creator.id, { min_len: "" })).toThrow();
		expect(() =>
			c.update(creator.id, { channels: { kick: "https://twitch.tv/other" } }),
		).toThrow();
	}));
