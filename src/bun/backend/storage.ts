import { atomicJSON, validateDestination } from "./storage-migration";
import type { Store } from "./store";
import { rmSync, existsSync } from "node:fs";
import {
	lstatSync,
	realpathSync,
	readdirSync,
	mkdirSync,
	statfsSync,
	writeFileSync,
	readFileSync,
	unlinkSync,
} from "node:fs";
import { resolve, join, dirname, isAbsolute, parse, relative } from "node:path";
import { homedir } from "node:os";

export const folderBytes = (folder: string): number => {
	let total = 0;
	let names: string[];
	try {
		names = readdirSync(folder);
	} catch {
		return 0;
	}
	for (const name of names) {
		try {
			const path = join(folder, name),
				s = lstatSync(path);
			if (s.isSymbolicLink()) continue;
			total += s.isDirectory() ? folderBytes(path) : s.size;
		} catch {
			/* Concurrent removals do not prevent counting other files. */
		}
	}
	return total;
};
export class Storage {
	private used = { at: 0, bytes: 0 };
	constructor(
		readonly root: string,
		readonly choiceFile: string,
		readonly fixed = false,
		readonly minFreeGB = 3,
	) {}
	usedBytes() {
		if (Date.now() - this.used.at > 60000)
			this.used = { at: Date.now(), bytes: folderBytes(this.root) };
		return this.used.bytes;
	}
	pending() {
		try {
			const p: unknown = JSON.parse(readFileSync(this.choiceFile, "utf8")).path;
			return typeof p === "string" && resolve(p) !== realpathSync(this.root) ? p : "";
		} catch {
			return "";
		}
	}
	info() {
		let free = 0,
			total = 0;
		try {
			const s = statfsSync(this.root);
			free = (s.bavail * s.bsize) / 1e9;
			total = (s.blocks * s.bsize) / 1e9;
		} catch {
			// Unavailable drives report full so callers can show storage recovery.
		}
		return {
			path: resolve(this.root),
			drive: parse(resolve(this.root)).root,
			free_gb: Math.round(free * 10) / 10,
			total_gb: Math.round(total * 10) / 10,
			used_gb: Math.round(this.usedBytes() / 1e7) / 100,
			min_free_gb: this.minFreeGB,
			full: free < this.minFreeGB,
			fixed: this.fixed,
			pending: this.pending(),
			local: true,
		};
	}
	fullMessage() {
		return (
			"The drive Cutsy saves to (" +
			parse(resolve(this.root)).root +
			") is almost full: " +
			this.info().free_gb.toFixed(1) +
			" GB free. Free space or choose a larger drive in Settings, Storage."
		);
	}
	change(path: string, move = true) {
		if (this.fixed)
			throw new Error("The folder is set with CUTSY_DATA. Change that setting first.");
		const raw = path
			.trim()
			.replace(/^"|"$/g, "")
			.replace(/^~(?=\/|$)/, homedir());
		if (!raw || !isAbsolute(raw)) throw new Error("Choose an absolute folder path.");
		// Resolve the nearest existing ancestor before creating directories.
		let ancestor = resolve(raw);
		const tail: string[] = [];
		while (true) {
			try {
				ancestor = realpathSync(ancestor);
				break;
			} catch {
				if (dirname(ancestor) === ancestor) throw new Error("Folder is unavailable");
				tail.unshift(parse(ancestor).base);
				ancestor = dirname(ancestor);
			}
		}
		const target = join(ancestor, ...tail),
			old = realpathSync(this.root);
		const within = (a: string, b: string) => {
			const r = relative(a, b);
			return !r || (!r.startsWith("..") && !isAbsolute(r));
		};
		if (within(old, target) || within(target, old))
			throw new Error("Choose a folder outside the current folder and its parents.");
		mkdirSync(target, { recursive: true });
		const probe = join(target, ".cutsy-write-test-" + crypto.randomUUID());
		writeFileSync(probe, "ok", { flag: "wx" });
		unlinkSync(probe);
		const s = statfsSync(target);
		const need = move ? this.usedBytes() : 0;
		validateDestination(old, target, this.minFreeGB * 1e9, need);
		if (move && readdirSync(target).length)
			throw new Error("The destination must be empty before migration");
		if (s.bavail * s.bsize < need + this.minFreeGB * 1e9)
			throw new Error("There is not enough room in that folder.");
		mkdirSync(dirname(this.choiceFile), { recursive: true });
		atomicJSON(this.choiceFile, { path: target, ...(move ? { move_from: old } : {}) });
		return { path: target, move };
	}
	cancelChange() {
		if (this.pending()) {
			atomicJSON(this.choiceFile, { path: realpathSync(this.root) });
		}
	}
}

// Cleanup is conservative: any active job blocks deletion, and all retained clips,
// posts, entities, path references and active media leases protect their assets.
export const cleanupStorage = (store: Store, targetFreeBytes = 3e9, now = Date.now()) => {
	if (store.get("internal.storageMigrating", false)) return { removed: 0, bytes: 0 };
	const disk = statfsSync(store.root);
	if (disk.bavail * disk.bsize >= targetFreeBytes) return { removed: 0, bytes: 0 };
	const jobs = store.jobs();
	if (store.hasActiveWork()) return { removed: 0, bytes: 0 };
	const protectedPaths = new Set<string>();
	const collect = (value: unknown) => {
		if (typeof value === "string" && isAbsolute(value))
			protectedPaths.add(resolve(value));
		else if (Array.isArray(value)) value.forEach(collect);
		else if (value && typeof value === "object") Object.values(value).forEach(collect);
	};
	const clips = store.clips(),
		posts = store.posts();
	const protectedJobs = new Set(
		clips
			.filter((c) => c.state !== "dropped" || posts.some((p) => p.clipId === c.id))
			.map((c) => c.jobId),
	);
	for (const c of clips)
		if (c.state !== "dropped" || posts.some((p) => p.clipId === c.id)) collect(c);
	for (const p of posts) collect(p);
	for (const kind of ["creator", "template", "campaign", "account"])
		for (const entity of store.entities(kind)) collect(entity);
	collect(store.settings());
	for (const j of jobs)
		if (protectedJobs.has(j.id)) {
			collect(j);
			protectedPaths.add(join(store.root, "jobs", j.id));
		}
	store.db.exec(
		"CREATE TABLE IF NOT EXISTS media_leases(path TEXT PRIMARY KEY,expires INTEGER)",
	);
	for (const row of store.db
		.query<{ path: string }, [number]>("SELECT path FROM media_leases WHERE expires>?")
		.all(now))
		protectedPaths.add(resolve(row.path));
	const candidates: { path: string; time: number; bytes: number }[] = [];
	for (const folder of ["tmp", "jobs", "clips"]) {
		const base = join(store.root, folder);
		if (
			!existsSync(base) ||
			lstatSync(base).isSymbolicLink() ||
			!lstatSync(base).isDirectory()
		)
			continue;
		for (const name of readdirSync(base)) {
			const path = join(base, name),
				stat = lstatSync(path);
			if (stat.isSymbolicLink() || now - stat.mtimeMs < 86400000) continue;
			if (
				[...protectedPaths].some(
					(p) => p === path || p.startsWith(path + "/") || path.startsWith(p + "/"),
				)
			)
				continue;
			candidates.push({
				path,
				time: stat.mtimeMs,
				bytes: stat.isDirectory() ? folderBytes(path) : stat.size,
			});
		}
	}
	let removed = 0,
		bytes = 0;
	for (const c of candidates.sort((a, b) => a.time - b.time)) {
		const disk = statfsSync(store.root);
		if (disk.bavail * disk.bsize >= targetFreeBytes) break;
		store.db
			.transaction(() => {
				if (store.hasActiveWork()) return;
				const leased = store.db
					.query<{ path: string }, [number]>(
						"SELECT path FROM media_leases WHERE expires>?",
					)
					.all(now);
				if (
					leased.some(
						({ path }) =>
							path === c.path ||
							path.startsWith(c.path + "/") ||
							c.path.startsWith(path + "/"),
					)
				)
					return;
				rmSync(c.path, { recursive: true, force: true });
				removed++;
				bytes += c.bytes;
			})
			.immediate();
	}
	return { removed, bytes };
};
export const leaseMedia = (store: Store, path: string, until = Date.now() + 3600000) => {
	store.db.exec(
		"CREATE TABLE IF NOT EXISTS media_leases(path TEXT PRIMARY KEY,expires INTEGER)",
	);
	store.db
		.query(
			"INSERT INTO media_leases VALUES(?,?) ON CONFLICT(path) DO UPDATE SET expires=max(expires,excluded.expires)",
		)
		.run(resolve(path), until);
};
