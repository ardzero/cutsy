import { basename, extname } from "node:path";
import { statSync } from "node:fs";
import { importPreviewSchema, type Options, type StagedFile } from "../../shared/model";
import { pickLinks, isChannel, channelNote } from "../../shared/import-links";
import { validateSourceUrl, type Media } from "./media";
import type { Store } from "./store";
const limit = 5;
const videoExtensions = new Set([
	".mp4",
	".mov",
	".mkv",
	".webm",
	".m4v",
	".avi",
	".ts",
	".flv",
	".mpeg",
	".mpg",
	".wmv",
	".m2ts",
	".mts",
	".3gp",
	".3g2",
]);
interface ChosenFile extends StagedFile {
	path: string;
}
export function importUrl(value: string): string {
	const picked = pickLinks(value)[0];
	if (!picked) throw new Error("Paste a full YouTube, Twitch or Kick video link.");
	const url = validateSourceUrl(picked);
	if (isChannel(url)) throw new Error(channelNote);
	return url;
}
export class ImportDrafts {
	private readonly files = new Map<string, ChosenFile>();
	constructor(
		readonly store: Store,
		readonly picker: () => Promise<string[]>,
		readonly metadata: Media["metadata"],
	) {}
	path(id: string): string | undefined {
		return this.files.get(id)?.path;
	}
	discard(id: string): void {
		this.files.delete(id);
	}
	private requireFile(id: string): ChosenFile {
		const file = this.files.get(id);
		if (!file) throw new Error("That file selection has expired. Choose it again.");
		return file;
	}
	async pick(existing: string[], linkCount: number) {
		const current = [...new Set(existing)].map((id) => this.requireFile(id));
		const selected: ChosenFile[] = [];
		let skipped = 0;
		for (const path of await this.picker()) {
			const info = statSync(path);
			if (
				!info.isFile() ||
				!(
					Bun.file(path).type.startsWith("video/") ||
					videoExtensions.has(extname(path).toLowerCase())
				)
			)
				throw new Error(`${basename(path)} is not a video file.`);
			const name = basename(path);
			if (
				[...current, ...selected].some(
					(file) => file.name === name && file.size === info.size,
				)
			)
				continue;
			if (current.length + selected.length + linkCount >= limit) {
				skipped++;
				continue;
			}
			selected.push({ id: crypto.randomUUID(), name, size: info.size, path });
		}
		for (const file of selected) this.files.set(file.id, file);
		return { files: selected.map(({ id, name, size }) => ({ id, name, size })), skipped };
	}
	async preview(value: string) {
		const url = importUrl(value);
		const data = await this.metadata(url);
		if (data.live)
			throw new Error(
				"That video is live. Add the channel as a streamer and press Start recording.",
			);
		let thumbnail = "";
		try {
			const parsed = new URL(data.thumbnail);
			if (
				parsed.protocol === "https:" ||
				/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(data.thumbnail)
			)
				thumbnail = parsed.href;
		} catch {}
		return importPreviewSchema.parse({ ...data, url, thumbnail });
	}
	queue(ids: string[], values: string[], options: Options) {
		const files = [...new Set(ids)].map((id) => this.requireFile(id));
		const urls = [...new Set(values.map(importUrl))];
		const count = files.length + urls.length;
		if (!count) throw new Error("Add a video link or choose a video file first.");
		if (count > limit)
			throw new Error("You can send up to 5 videos at a time. Remove one first.");
		const busy = this.store
			.jobs()
			.filter(
				(job) =>
					["file", "url", "live"].includes(job.kind) &&
					["queued", "running"].includes(job.state),
			).length;
		if (busy + count > limit)
			throw new Error("You already have videos in progress. Wait for one to finish.");
		for (const file of files)
			if (!statSync(file.path).isFile())
				throw new Error(`${file.name} is no longer available. Choose it again.`);
		const jobs = this.store.db.transaction(() => [
			...files.map((file) => this.store.createJob(file.path, "file", options, file.name)),
			...urls.map((url) => this.store.createJob(url, "url", options, url)),
		])();
		for (const file of files) this.files.delete(file.id);
		return jobs;
	}
}
