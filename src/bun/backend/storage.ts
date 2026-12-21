import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import {
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	realpathSync,
	renameSync,
	rmSync,
	rmdirSync,
	statfsSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import type { Store } from "./store";
import { freeBytes } from "./util";

/* Cross-platform default Cutsy workspace folder. */
export const defaultDataRoot = () => {
	if (process.platform === "darwin")
		return join(homedir(), "Library", "Application Support", "com.ardzero.cutsy");
	if (process.platform === "win32")
		return join(
			process.env.APPDATA || join(homedir(), "AppData", "Roaming"),
			"com.ardzero.cutsy",
		);
	return join(
		process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"),
		"com.ardzero.cutsy",
	);
};

export const atomicJSON = (path: string, value: unknown) => {
	mkdirSync(dirname(path), { recursive: true });
	const tmp = `${path}.${randomUUID()}.tmp`;
	writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
	renameSync(tmp, path);
};

export const readJSON = <T = unknown>(path: string): T | null => {
	try {
		return JSON.parse(readFileSync(path, "utf8")) as T;
	} catch {
		return null;
	}
};

const within = (parent: string, path: string) => {
	const r = relative(parent, path);
	return (
		!r ||
		(r !== ".." && !r.startsWith(`..${sep}`) && !r.startsWith("../") && !isAbsolute(r))
	);
};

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
			const p = join(folder, name);
			const s = lstatSync(p);
			if (!s.isSymbolicLink()) total += s.isDirectory() ? folderBytes(p) : s.size;
		} catch {}
	}
	return total;
};

export const validateDestination = (
	source: string,
	target: string,
	minFreeBytes: number,
	needed: number,
) => {
	const old = realpathSync(source);
	const dest = realpathSync(target);
	if (within(old, dest) || within(dest, old))
		throw new Error("Choose a folder outside the current folder and its parents.");
	if (!(lstatSync(dest).mode & 0o222)) throw new Error("The target folder is read-only");
	if (freeBytes(dest) < needed + minFreeBytes)
		throw new Error("There is not enough room in that folder.");
	return dest;
};

const rewriteMediaPaths = (dbPath: string, old: string, target: string) => {
	const db = new Database(dbPath);
	// JSON columns escape Windows backslashes (`C:\\...`), so match and rewrite both raw and JSON forms.
	const oldJson = JSON.stringify(old).slice(1, -1);
	const targetJson = JSON.stringify(target).slice(1, -1);
	const swap = (s: string) =>
		s
			.replaceAll(oldJson, targetJson)
			.replaceAll(old, target)
			.replaceAll(encodeURI(old), encodeURI(target));
	try {
		db.transaction(() => {
			for (const [table, col] of [
				["settings", "value"],
				["jobs", "data"],
				["clips", "data"],
				["entities", "data"],
			] as const) {
				for (const { rowid, v } of db
					.query<{ rowid: number; v: string }, [string, string]>(
						`SELECT rowid, ${col} AS v FROM ${table} WHERE instr(${col}, ?) > 0 OR instr(${col}, ?) > 0`,
					)
					.all(old, oldJson))
					db.query(`UPDATE ${table} SET ${col}=? WHERE rowid=?`).run(swap(v), rowid);
			}
			db.query(
				"UPDATE settings SET value='false' WHERE key='internal.storageMigrating'",
			).run();
		})();
		if (
			db.query<{ integrity_check: string }, []>("PRAGMA integrity_check").get()
				?.integrity_check !== "ok"
		)
			throw new Error("Migrated database failed integrity verification");
		db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
	} finally {
		db.close(true);
	}
};

export const resolveStorage = (
	fallback: string,
	choiceFile: string,
	options: { minFreeBytes?: number } = {},
) => {
	if (!existsSync(choiceFile)) return fallback;
	const choice = JSON.parse(readFileSync(choiceFile, "utf8")) as {
		path: string;
		move_from?: string;
	};
	if (!isAbsolute(choice.path)) throw new Error("Invalid storage choice");
	const target = resolve(choice.path);
	mkdirSync(target, { recursive: true });
	if (!choice.move_from) return target;
	const source = resolve(choice.move_from);
	if (readdirSync(target).length)
		throw new Error("The destination must be empty before migration");
	validateDestination(source, target, options.minFreeBytes ?? 3e9, folderBytes(source));
	const staging = join(dirname(target), `.cutsy-migration-${crypto.randomUUID()}`);
	const tombstone = `${source}.cutsy-retired-${crypto.randomUUID()}`;
	try {
		const dbPath = join(source, "cutsy.sqlite");
		if (existsSync(dbPath)) {
			const db = new Database(dbPath);
			try {
				if (db.query("SELECT 1 FROM jobs WHERE state='running' LIMIT 1").get())
					throw Error("The workspace is still in use");
				db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
			} finally {
				db.close(true);
			}
		}
		cpSync(source, staging, { recursive: true, dereference: false });
		if (existsSync(join(staging, "cutsy.sqlite")))
			rewriteMediaPaths(join(staging, "cutsy.sqlite"), source, target);
		rmdirSync(target);
		renameSync(staging, target);
		atomicJSON(choiceFile, { path: target });
		if (existsSync(source)) {
			renameSync(source, tombstone);
			rmSync(tombstone, { recursive: true, force: true });
		}
		return target;
	} catch (error) {
		rmSync(staging, { recursive: true, force: true });
		throw error;
	}
};

export const startStorage = (fallback: string, choiceFile: string) => {
	try {
		return resolveStorage(fallback, choiceFile);
	} catch {
		const from = readJSON<{ move_from?: string }>(choiceFile)?.move_from;
		return from && existsSync(from) ? from : fallback;
	}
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
		const p = readJSON<{ path?: unknown }>(this.choiceFile)?.path;
		return typeof p === "string" && resolve(p) !== realpathSync(this.root) ? p : "";
	}

	info() {
		let free = 0;
		let total = 0;
		try {
			const s = statfsSync(this.root);
			free = (s.bavail * s.bsize) / 1e9;
			total = (s.blocks * s.bsize) / 1e9;
		} catch {}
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

	change(path: string, move = true) {
		if (this.fixed)
			throw new Error("The folder is set with CUTSY_DATA. Change that setting first.");
		const raw = path
			.trim()
			.replace(/^"|"$/g, "")
			.replace(/^~(?=[\\/]|$)/, homedir());
		if (!raw || !isAbsolute(raw)) throw new Error("Choose an absolute folder path.");
		let ancestor = resolve(raw);
		const tail: string[] = [];
		for (;;) {
			try {
				ancestor = realpathSync(ancestor);
				break;
			} catch {
				if (dirname(ancestor) === ancestor) throw new Error("Folder is unavailable");
				tail.unshift(parse(ancestor).base);
				ancestor = dirname(ancestor);
			}
		}
		const target = join(ancestor, ...tail);
		const old = realpathSync(this.root);
		if (within(old, target) || within(target, old))
			throw new Error("Choose a folder outside the current folder and its parents.");
		mkdirSync(target, { recursive: true });
		const probe = join(target, `.cutsy-write-test-${crypto.randomUUID()}`);
		writeFileSync(probe, "ok", { flag: "wx" });
		unlinkSync(probe);
		validateDestination(old, target, this.minFreeGB * 1e9, move ? this.usedBytes() : 0);
		if (move && readdirSync(target).length)
			throw new Error("The destination must be empty before migration");
		atomicJSON(this.choiceFile, { path: target, ...(move ? { move_from: old } : {}) });
		return { path: target, move };
	}

	cancelChange() {
		if (this.pending()) atomicJSON(this.choiceFile, { path: realpathSync(this.root) });
	}
}

export const cleanupStorage = (store: Store, targetFreeBytes = 3e9, now = Date.now()) => {
	if (
		store.get("internal.storageMigrating", false) ||
		freeBytes(store.root) >= targetFreeBytes ||
		store.hasActiveWork()
	)
		return { removed: 0, bytes: 0 };
	const keep = new Set<string>();
	const keepJob = new Set<string>();
	for (const c of store.clips())
		if (c.state !== "dropped") {
			keepJob.add(c.jobId);
			if (c.file) keep.add(resolve(c.file));
			if (c.retainedSource?.path) keep.add(resolve(c.retainedSource.path));
		}
	for (const j of store.jobs())
		if (keepJob.has(j.id)) keep.add(join(store.root, "jobs", j.id));
	const keepList = [...keep];
	const candidates: { path: string; time: number; bytes: number }[] = [];
	for (const folder of ["tmp", "jobs", "clips"]) {
		const base = join(store.root, folder);
		if (!existsSync(base) || lstatSync(base).isSymbolicLink()) continue;
		for (const name of readdirSync(base)) {
			const p = join(base, name);
			const s = lstatSync(p);
			if (s.isSymbolicLink() || now - s.mtimeMs < 86400000) continue;
			if (
				keepList.some(
					(k) => k === p || k.startsWith(`${p}${sep}`) || p.startsWith(`${k}${sep}`),
				)
			)
				continue;
			candidates.push({
				path: p,
				time: s.mtimeMs,
				bytes: s.isDirectory() ? folderBytes(p) : s.size,
			});
		}
	}
	let removed = 0;
	let bytes = 0;
	for (const c of candidates.sort((a, b) => a.time - b.time)) {
		if (freeBytes(store.root) >= targetFreeBytes || store.hasActiveWork()) break;
		rmSync(c.path, { recursive: true, force: true });
		removed++;
		bytes += c.bytes;
	}
	return { removed, bytes };
};
