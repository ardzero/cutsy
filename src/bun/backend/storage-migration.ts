import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import {
	closeSync,
	existsSync,
	fsyncSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	readdirSync,
	readSync,
	realpathSync,
	renameSync,
	rmdirSync,
	rmSync,
	statfsSync,
	writeFileSync,
	copyFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export const atomicJSON = (path: string, value: unknown) => {
	mkdirSync(dirname(path), { recursive: true });
	const tmp = path + ".tmp";
	writeFileSync(tmp, JSON.stringify(value));
	const fd = openSync(tmp, "r");
	try {
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
	renameSync(tmp, path);
	const directory = openSync(dirname(path), "r");
	try {
		fsyncSync(directory);
	} finally {
		closeSync(directory);
	}
};
const inside = (parent: string, path: string) => {
	const r = relative(parent, path);
	return !r || (r !== ".." && !r.startsWith("../") && !isAbsolute(r));
};
export const validateDestination = (
	source: string,
	target: string,
	minFreeBytes: number,
	needed: number,
) => {
	const old = realpathSync(source),
		dest = realpathSync(target);
	if (inside(old, dest) || inside(dest, old))
		throw new Error("Choose a folder outside the current folder and its parents.");
	if (!(lstatSync(dest).mode & 0o222)) throw new Error("The target folder is read-only");
	const disk = statfsSync(dest);
	if (disk.bavail * disk.bsize < needed + minFreeBytes)
		throw new Error("There is not enough room in that folder.");
	return dest;
};
interface Entry {
	path: string;
	size: number;
	hash: string;
}
const hashFile = (path: string) => {
	const fd = openSync(path, "r"),
		hash = createHash("sha256"),
		buffer = Buffer.alloc(1024 * 1024);
	try {
		let n: number;
		while ((n = readSync(fd, buffer, 0, buffer.length, null)))
			hash.update(buffer.subarray(0, n));
		return hash.digest("hex");
	} finally {
		closeSync(fd);
	}
};
const inventory = (root: string, prefix = ""): Entry[] => {
	const entries: Entry[] = [];
	for (const name of readdirSync(join(root, prefix)).sort()) {
		const path = join(prefix, name),
			full = join(root, path),
			s = lstatSync(full);
		if (s.isSymbolicLink() || (!s.isFile() && !s.isDirectory()))
			throw new Error("Migration refuses symbolic links and special files");
		if (s.isDirectory()) entries.push(...inventory(root, path));
		else entries.push({ path, size: s.size, hash: hashFile(full) });
	}
	return entries;
};
const quote = (s: string) => '"' + s.replaceAll('"', '""') + '"';
export const rewriteMediaPaths = (path: string, old: string, target: string) => {
	const db = new Database(path);
	const rewrite = (value: unknown): unknown => {
		if (typeof value === "string") {
			if (value === old || value.startsWith(old + "/"))
				return target + value.slice(old.length);
			if (value.startsWith("file://")) {
				try {
					const u = new URL(value);
					const p = decodeURIComponent(u.pathname);
					if (p === old || p.startsWith(old + "/")) {
						u.pathname = target + p.slice(old.length);
						return u.href;
					}
				} catch {}
			}
			return value;
		}
		if (Array.isArray(value)) return value.map(rewrite);
		if (value && typeof value === "object")
			return Object.fromEntries(
				Object.entries(value).map(([k, v]) => [String(rewrite(k)), rewrite(v)]),
			);
		return value;
	};
	try {
		db.transaction(() => {
			const tables = db
				.query<{ name: string }, []>(
					"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
				)
				.all();
			for (const { name } of tables) {
				const cols = db
					.query<{ name: string; type: string }, []>(
						"PRAGMA table_info(" + quote(name) + ")",
					)
					.all()
					.filter((c) => /TEXT|CHAR|CLOB/i.test(c.type));
				for (const col of cols) {
					const values = db
						.query<{ v: string }, []>(
							"SELECT DISTINCT " +
								quote(col.name) +
								" AS v FROM " +
								quote(name) +
								" WHERE typeof(" +
								quote(col.name) +
								")='text'",
						)
						.all();
					for (const { v } of values) {
						let updated: string;
						try {
							updated = JSON.stringify(rewrite(JSON.parse(v)));
						} catch {
							updated = String(rewrite(v));
						}
						if (updated !== v)
							db.query(
								"UPDATE " +
									quote(name) +
									" SET " +
									quote(col.name) +
									"=? WHERE " +
									quote(col.name) +
									"=?",
							).run(updated, v);
					}
				}
			}
		})();
		db.query(
			"UPDATE settings SET value='false' WHERE key='internal.storageMigrating'",
		).run();
		const check = db
			.query<{ integrity_check: string }, []>("PRAGMA integrity_check")
			.get();
		if (check?.integrity_check !== "ok")
			throw new Error("Migrated database failed integrity verification");
		db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
	} finally {
		db.close();
	}
};
export type MigrationStep =
	| "copying"
	| "copied"
	| "rewritten"
	| "switched"
	| "cleaning"
	| "complete";
interface Choice {
	path: string;
	move_from?: string;
	migration?: { id: string; source: string; stage: MigrationStep; entries?: Entry[] };
}
export const resolveStorage = (
	fallback: string,
	choiceFile: string,
	options: { minFreeBytes?: number; step?: (step: MigrationStep) => void } = {},
) => {
	if (!existsSync(choiceFile)) return fallback;
	let choice = JSON.parse(readFileSync(choiceFile, "utf8")) as Choice;
	if (!isAbsolute(choice.path)) throw new Error("Invalid storage choice");
	const target = resolve(choice.path);
	if (!choice.move_from && !choice.migration) {
		mkdirSync(target, { recursive: true });
		return target;
	}
	const source = resolve(choice.migration?.source ?? choice.move_from!);
	const id = choice.migration?.id ?? crypto.randomUUID();
	const staging = join(dirname(target), ".cutsy-migration-" + id);
	const tombstone = source + ".cutsy-retired-" + id;
	let stage = choice.migration?.stage;
	const mark = (next: MigrationStep, entries = choice.migration?.entries) => {
		stage = next;
		choice = { path: target, migration: { id, source, stage: next, entries } };
		atomicJSON(choiceFile, choice);
		options.step?.(next);
	};
	if (stage === "complete") return target;
	if (stage !== "switched" && stage !== "cleaning") {
		mkdirSync(target, { recursive: true });
		if (!stage && readdirSync(target).length)
			throw new Error("The destination must be empty before migration");
		if (stage === "rewritten" && existsSync(join(target, ".cutsy-migration-owner"))) {
			// The staging directory was atomically published before the switch journal write.
			if (readFileSync(join(target, ".cutsy-migration-owner"), "utf8") !== id)
				throw new Error("Migration ownership mismatch");
			mark("switched");
		} else {
			const dbPath = join(source, "cutsy.sqlite");
			if (existsSync(dbPath)) {
				const db = new Database(dbPath);
				try {
					db.transaction(() => {
						const owner = db
							.query<{ value: string }, []>(
								"SELECT value FROM settings WHERE key='internal.appPid'",
							)
							.get();
						const pid = owner ? Number(JSON.parse(owner.value)) : 0;
						if (Number.isInteger(pid) && pid > 0) {
							let alive = true;
							try {
								process.kill(pid, 0);
							} catch (error) {
								if ((error as NodeJS.ErrnoException).code === "ESRCH") alive = false;
							}
							if (alive) throw Error("The workspace is still in use");
						}
						if (db.query("SELECT 1 FROM jobs WHERE state='running' LIMIT 1").get())
							throw Error("The workspace is still in use");
						for (const table of ["leases", "media_leases"]) {
							if (
								db
									.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
									.get(table) &&
								db.query(`SELECT 1 FROM ${table} WHERE expires>? LIMIT 1`).get(Date.now())
							)
								throw Error("The workspace has active media operations");
						}
						db.query(
							"INSERT INTO settings VALUES('internal.storageMigrating','true') ON CONFLICT(key) DO UPDATE SET value='true'",
						).run();
					}).immediate();
					const r = db
						.query<{ busy: number }, []>("PRAGMA wal_checkpoint(TRUNCATE)")
						.get();
					if (r?.busy) throw new Error("The workspace is still in use");
				} finally {
					db.close();
				}
			}
			const entries = inventory(source),
				bytes = entries.reduce((n, e) => n + e.size, 0);
			validateDestination(source, target, options.minFreeBytes ?? 3e9, bytes);
			mark("copying", entries);
			rmSync(staging, { recursive: true, force: true });
			mkdirSync(staging, { recursive: true });
			for (const e of entries) {
				const to = join(staging, e.path);
				mkdirSync(dirname(to), { recursive: true });
				copyFileSync(join(source, e.path), to);
				const fd = openSync(to, "r");
				try {
					fsyncSync(fd);
				} finally {
					closeSync(fd);
				}
			}
			const copied = inventory(staging);
			if (JSON.stringify(entries) !== JSON.stringify(copied))
				throw new Error("Storage copy verification failed");
			mark("copied", entries);
			if (existsSync(join(staging, "cutsy.sqlite")))
				rewriteMediaPaths(join(staging, "cutsy.sqlite"), source, target);
			mark("rewritten", entries);
			writeFileSync(join(staging, ".cutsy-migration-owner"), id);
			if (readdirSync(target).length)
				throw new Error("The destination changed during migration");
			rmdirSync(target);
			renameSync(staging, target);
			const parent = openSync(dirname(target), "r");
			try {
				fsyncSync(parent);
			} finally {
				closeSync(parent);
			}
			mark("switched", entries);
		}
	}
	// Only a verified, committed destination can authorize retirement of the source.
	if (readFileSync(join(target, ".cutsy-migration-owner"), "utf8") !== id)
		throw new Error("Migration ownership mismatch");
	if (stage !== "cleaning" && existsSync(source)) {
		for (const entry of choice.migration?.entries ?? []) {
			if (/^cutsy\.sqlite(?:-wal|-shm)?$/.test(entry.path)) continue;
			const path = join(target, entry.path);
			if (
				!existsSync(path) ||
				lstatSync(path).size !== entry.size ||
				hashFile(path) !== entry.hash
			)
				throw Error("Published storage verification failed");
		}
	}
	if (stage !== "cleaning") {
		if (existsSync(source)) renameSync(source, tombstone);
		mark("cleaning");
	}
	rmSync(tombstone, { recursive: true, force: true });
	mark("complete");
	return target;
};

// Pre-switch failures boot the intact original. Post-switch cleanup failures boot
// the verified destination and leave the journal for the next startup to resume.
export const startStorage = (fallback: string, choiceFile: string) => {
	try {
		return resolveStorage(fallback, choiceFile);
	} catch {
		try {
			const choice = JSON.parse(readFileSync(choiceFile, "utf8")) as Choice;
			const stage = choice.migration?.stage;
			if (
				stage === "switched" &&
				choice.migration?.source &&
				existsSync(choice.migration.source)
			) {
				atomicJSON(choiceFile, { path: choice.migration.source });
				return unlockStorage(choice.migration.source);
			}
			if (stage === "switched" || stage === "cleaning" || stage === "complete")
				return choice.path;
			if (choice.migration?.source && existsSync(choice.migration.source))
				return unlockStorage(choice.migration.source);
			if (choice.move_from && existsSync(choice.move_from))
				return unlockStorage(choice.move_from);
		} catch {}
		return unlockStorage(fallback);
	}
};

const unlockStorage = (root: string) => {
	const path = join(root, "cutsy.sqlite");
	if (!existsSync(path)) return root;
	const db = new Database(path);
	try {
		db.query(
			"UPDATE settings SET value='false' WHERE key='internal.storageMigrating'",
		).run();
	} finally {
		db.close();
	}
	return root;
};
