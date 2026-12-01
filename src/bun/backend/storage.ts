import {
	lstatSync,
	realpathSync,
	readdirSync,
	mkdirSync,
	statfsSync,
	writeFileSync,
	renameSync,
	readFileSync,
	unlinkSync,
} from "node:fs";
import { resolve, join, dirname, isAbsolute, parse, relative } from "node:path";
import { homedir } from "node:os";

export const folderBytes = (folder: string): number => {
	let total = 0;
	for (const name of readdirSync(folder)) {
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
		readonly minFreeGB = 2,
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
		const s = statfsSync(this.root),
			free = (s.bavail * s.bsize) / 1e9;
		return {
			path: realpathSync(this.root),
			drive: parse(resolve(this.root)).root,
			free_gb: Math.round(free * 10) / 10,
			total_gb: Math.round((s.blocks * s.bsize) / 1e8) / 10,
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
		const need =
			lstatSync(target).dev !== lstatSync(old).dev && move ? this.usedBytes() : 0;
		if (s.bavail * s.bsize < need + this.minFreeGB * 1e9)
			throw new Error("There is not enough room in that folder.");
		mkdirSync(dirname(this.choiceFile), { recursive: true });
		const tmp = this.choiceFile + "." + crypto.randomUUID() + ".tmp";
		writeFileSync(
			tmp,
			JSON.stringify({ path: target, ...(move ? { move_from: old } : {}) }),
		);
		renameSync(tmp, this.choiceFile);
		return { path: target, move };
	}
	cancelChange() {
		if (this.pending()) {
			writeFileSync(this.choiceFile, JSON.stringify({ path: realpathSync(this.root) }));
		}
	}
}
