import { test, expect } from "bun:test";
import {
	mkdtempSync,
	realpathSync,
	mkdirSync,
	writeFileSync,
	readFileSync,
	existsSync,
	rmSync,
	chmodSync,
	utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { optionsSchema } from "../src/shared/model";
import { Store } from "../src/bun/backend/store";
import {
	atomicJSON,
	resolveStorage,
	startStorage,
	type MigrationStep,
} from "../src/bun/backend/storage-migration";
import { Storage, cleanupStorage, leaseMedia } from "../src/bun/backend/storage";
const fixture = () => {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "cutsy-migration-"))),
		old = join(dir, "old"),
		target = join(dir, "target"),
		choice = join(dir, "choice.json");
	const s = new Store(old);
	mkdirSync(join(old, "jobs", "video"), { recursive: true });
	writeFileSync(join(old, "jobs", "video", "video.mp4"), "fixture-media");
	s.set("nested", {
		path: join(old, "jobs", "video", "video.mp4"),
		array: [old, old + "-external/file"],
		uri: new URL("file://" + join(old, "jobs", "video", "video.mp4")).href,
	});
	s.db.exec("CREATE TABLE fixture_paths(id TEXT PRIMARY KEY,path TEXT,data TEXT)");
	s.db
		.query("INSERT INTO fixture_paths VALUES(?,?,?)")
		.run(
			"fixture",
			join(old, "jobs", "video", "video.mp4"),
			JSON.stringify({ [join(old, "jobs", "video")]: { file: old + "/file" } }),
		);
	s.close();
	mkdirSync(target);
	atomicJSON(choice, { path: target, move_from: old });
	return { dir, old, target, choice };
};
for (const crash of [
	"copying",
	"copied",
	"rewritten",
	"switched",
	"cleaning",
	"complete",
] satisfies MigrationStep[]) {
	test("storage migration resumes a crash after " + crash, () => {
		const f = fixture();
		try {
			expect(() =>
				resolveStorage(f.old, f.choice, {
					minFreeBytes: 0,
					step: (s) => {
						if (s === crash) throw Error("injected crash");
					},
				}),
			).toThrow("injected crash");
			if (["copying", "copied", "rewritten"].includes(crash)) {
				expect(existsSync(join(f.old, "cutsy.sqlite"))).toBe(true);
				const old = new Store(f.old);
				expect(old.get<{ path?: string }>("nested", {}).path).toBe(
					join(f.old, "jobs", "video", "video.mp4"),
				);
				old.close();
			}
			expect(resolveStorage(f.old, f.choice, { minFreeBytes: 0 })).toBe(f.target);
			const next = new Store(f.target);
			try {
				const n = next.get<{ path?: string; array?: string[]; uri?: string }>(
					"nested",
					{},
				);
				expect(n.path).toBe(join(f.target, "jobs", "video", "video.mp4"));
				expect(n.array).toEqual([f.target, f.old + "-external/file"]);
				expect(decodeURIComponent(n.uri ?? "")).toBe(
					"file://" + join(f.target, "jobs", "video", "video.mp4"),
				);
				expect(
					next.db.query<{ path: string }, []>("SELECT * FROM fixture_paths").get()?.path,
				).toBe(join(f.target, "jobs", "video", "video.mp4"));
			} finally {
				next.close();
			}
			expect(readFileSync(join(f.target, "jobs", "video", "video.mp4"), "utf8")).toBe(
				"fixture-media",
			);
			expect(existsSync(f.old)).toBe(false);
		} finally {
			rmSync(f.dir, { recursive: true, force: true });
		}
	});
}
test("migration fails closed on nonempty read-only undersized and same targets", () => {
	const f = fixture();
	try {
		writeFileSync(join(f.target, "precious"), "do not overwrite");
		expect(() => resolveStorage(f.old, f.choice, { minFreeBytes: 0 })).toThrow("empty");
		expect(startStorage(f.old, f.choice)).toBe(f.old);
		expect(readFileSync(join(f.target, "precious"), "utf8")).toBe("do not overwrite");
		rmSync(join(f.target, "precious"));
		chmodSync(f.target, 0o555);
		expect(() => resolveStorage(f.old, f.choice, { minFreeBytes: 0 })).toThrow(
			"read-only",
		);
		chmodSync(f.target, 0o755);
		expect(() =>
			resolveStorage(f.old, f.choice, { minFreeBytes: Number.MAX_SAFE_INTEGER }),
		).toThrow("room");
		const storage = new Storage(f.old, f.choice, false, 0);
		expect(() => storage.change(f.old)).toThrow("outside");
		expect(() => storage.change(join(f.old, "nested"))).toThrow("outside");
		expect(existsSync(join(f.old, "cutsy.sqlite"))).toBe(true);
	} finally {
		chmodSync(f.target, 0o755);
		rmSync(f.dir, { recursive: true, force: true });
	}
});
test("partial copy or verification failure retains original and can retry", () => {
	const f = fixture();
	try {
		expect(() =>
			resolveStorage(f.old, f.choice, {
				minFreeBytes: 0,
				step: (stage) => {
					if (stage === "copying") {
						const journal = JSON.parse(readFileSync(f.choice, "utf8"));
						// Simulate a concurrent source mutation between inventory and the copy.
						writeFileSync(join(f.old, "jobs", "video", "video.mp4"), "changed");
						expect(journal.migration.stage).toBe("copying");
					}
				},
			}),
		).toThrow("verification");
		expect(existsSync(f.old)).toBe(true);
		expect(resolveStorage(f.old, f.choice, { minFreeBytes: 0 })).toBe(f.target);
	} finally {
		rmSync(f.dir, { recursive: true, force: true });
	}
});
test("cleanup preserves media leases posted assets active jobs and recent files", () => {
	const f = fixture(),
		s = new Store(f.old),
		now = Date.now();
	s.db.query("DELETE FROM settings WHERE key=?").run("nested");
	const age = (path: string) =>
		utimesSync(path, new Date(now - 3 * 86400000), new Date(now - 3 * 86400000));
	try {
		for (const name of ["discard", "leased", "recent", "posted"]) {
			writeFileSync(join(f.old, "tmp", name), "data");
			if (name !== "recent") age(join(f.old, "tmp", name));
		}
		leaseMedia(s, join(f.old, "tmp", "leased"), now + 10000);
		s.savePost({
			id: "post",
			clipId: "x",
			accountId: "x",
			at: now,
			state: "posted",
			error: null,
			data: { file: join(f.old, "tmp", "posted") },
		});
		const result = cleanupStorage(s, Number.MAX_SAFE_INTEGER, now);
		expect(result.removed).toBe(1);
		expect(existsSync(join(f.old, "tmp", "discard"))).toBe(false);
		for (const name of ["leased", "recent", "posted"])
			expect(existsSync(join(f.old, "tmp", name))).toBe(true);
		const job = s.createJob("source", "url", optionsSchema.parse({}), "fixture");
		writeFileSync(join(f.old, "tmp", "active"), "data");
		age(join(f.old, "tmp", "active"));
		expect(cleanupStorage(s, Number.MAX_SAFE_INTEGER, now).removed).toBe(0);
		expect(s.job(job.id)?.state).toBe("queued");
	} finally {
		s.close();
		rmSync(f.dir, { recursive: true, force: true });
	}
});

test("corruption of a published destination rolls startup back to the intact source", () => {
	const f = fixture();
	try {
		expect(() =>
			resolveStorage(f.old, f.choice, {
				minFreeBytes: 0,
				step: (s) => {
					if (s === "switched") {
						writeFileSync(join(f.target, "jobs", "video", "video.mp4"), "corrupt");
						throw Error("injected stop");
					}
				},
			}),
		).toThrow("injected stop");
		expect(startStorage(f.old, f.choice)).toBe(f.old);
		expect(readFileSync(join(f.old, "jobs", "video", "video.mp4"), "utf8")).toBe(
			"fixture-media",
		);
		expect(JSON.parse(readFileSync(f.choice, "utf8")).path).toBe(f.old);
	} finally {
		rmSync(f.dir, { recursive: true, force: true });
	}
});

test("migration blocks worker claims until destination publication or fallback", () => {
	const f = fixture(),
		s = new Store(f.old);
	try {
		const job = s.createJob("fixture", "url", optionsSchema.parse({}), "fixture");
		expect(() =>
			resolveStorage(f.old, f.choice, {
				minFreeBytes: 0,
				step: (stage) => {
					if (stage === "copying") {
						expect(s.claim()).toBeUndefined();
						throw Error("stop");
					}
				},
			}),
		).toThrow("stop");
		// Force fallback from a capacity failure rather than resuming the valid copy.
		chmodSync(f.target, 0o555);
		expect(startStorage(f.old, f.choice)).toBe(f.old);
		chmodSync(f.target, 0o755);
		expect(s.claim()?.id).toBe(job.id);
	} finally {
		s.close();
		chmodSync(f.target, 0o755);
		rmSync(f.dir, { recursive: true, force: true });
	}
});

test("startup migration refuses a workspace still owned by a live app process", () => {
	const f = fixture(),
		s = new Store(f.old);
	try {
		s.set("internal.appPid", process.pid);
		expect(() => resolveStorage(f.old, f.choice, { minFreeBytes: 0 })).toThrow(
			"still in use",
		);
		expect(existsSync(join(f.old, "jobs", "video", "video.mp4"))).toBe(true);
	} finally {
		s.close();
		rmSync(f.dir, { recursive: true, force: true });
	}
});
