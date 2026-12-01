import { existsSync, lstatSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { join, resolve, relative, isAbsolute } from "node:path";
import type { Store } from "./store";
export const inside = (folder: string, path: string) => {
	const rel = relative(folder, resolve(path));
	return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};
const rejectLinks = (path: string) => {
	const info = lstatSync(path);
	if (info.isSymbolicLink()) throw new Error("Refusing to delete a symbolic link");
	if (info.isDirectory())
		for (const name of readdirSync(path)) rejectLinks(join(path, name));
};
export const deleteJobFiles = (store: Store, id: string) => {
	const job = store.job(id);
	if (!job || ["queued", "running"].includes(job.state) || job.stage === "Stopping")
		throw new Error("Cancel the job before deleting it");
	const root = realpathSync(store.root),
		jobs = join(root, "jobs"),
		folder = resolve(jobs, id);
	if (!inside(jobs, folder) || id.includes("/") || id.includes("\\"))
		throw new Error("Invalid job directory");
	if (lstatSync(jobs).isSymbolicLink())
		throw new Error("Refusing a linked jobs directory");
	const clips = store.clips(id),
		ids = new Set(clips.map((clip) => clip.id));
	if (store.posts().some((post) => ids.has(post.clipId) && post.state !== "cancelled"))
		throw new Error("Keep posted assets to preserve history");
	if (clips.some((clip) => store.clipInUse(clip.id)))
		throw new Error("This video's assets are in use");
	if (
		store
			.jobs()
			.some(
				(job) =>
					job.kind === "render" &&
					ids.has(String(job.checkpoint.clipId)) &&
					["queued", "running"].includes(job.state),
			)
	)
		throw new Error("Cancel all clip renders before deleting this video");
	if (
		store
			.clips()
			.some(
				(clip) =>
					clip.jobId !== id &&
					[clip.file, clip.retainedSource?.path].some(
						(path) => path && inside(folder, path),
					),
			)
	)
		throw new Error("Another clip uses this video's assets");
	if (
		store
			.jobs()
			.some(
				(job) =>
					job.id !== id &&
					typeof job.checkpoint.source === "string" &&
					inside(folder, job.checkpoint.source),
			)
	)
		throw new Error("Another job uses this video's source");
	if (!existsSync(folder)) return;
	rejectLinks(folder);
	if (!inside(root, realpathSync(folder)))
		throw new Error("Job directory is outside the workspace");
	rmSync(folder, { recursive: true });
};
