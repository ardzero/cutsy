import { createHash } from "node:crypto";
import {
	createReadStream,
	createWriteStream,
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { run } from "./process";
import type { Store } from "./store";
import type { InstallState } from "../../shared/model";

/* Joins an error with its causes, e.g. "fetch failed: getaddrinfo ENOTFOUND github.com", so the UI can say why. */
export const describeError = (error: unknown) => {
	const parts: string[] = [];
	for (
		let cur = error;
		cur && parts.length < 4;
		cur = (cur as { cause?: unknown }).cause
	) {
		const text = cur instanceof Error ? cur.message : String(cur);
		const code = (cur as { code?: unknown }).code;
		parts.push(code && !text.includes(String(code)) ? `${text} (${code})` : text);
	}
	return [...new Set(parts)].join(": ");
};

export interface Artifact {
	id: string;
	platform?: string;
	version: string;
	url: string;
	sha256: string;
	archive: "tar.bz2" | "tar.gz" | "zip" | "raw";
	entry: string;
	license: string;
	source: string;
}

export const currentPlatform = () => `${process.platform}-${process.arch}`;

export const safeEntry = (entry: string) =>
	!entry.startsWith("/") &&
	!/^[a-z]:/i.test(entry) &&
	!entry.split(/[\\/]/).includes("..") &&
	!entry.includes("\0");

export const loadManifest = async (
	path: string,
	platform = currentPlatform(),
): Promise<Artifact[]> =>
	((await Bun.file(path).json()) as Artifact[])
		.filter((a) => !a.platform || a.platform === platform)
		.map((a) => {
			if (!a.url.startsWith("bundle:")) return a;
			const name = a.url.slice(7);
			if (!safeEntry(name)) throw new Error("Unsafe bundled artifact path");
			return { ...a, url: pathToFileURL(join(dirname(path), "tools", name)).href };
		});

export const sha256 = async (path: string) => {
	const hash = createHash("sha256");
	for await (const bytes of createReadStream(path)) hash.update(bytes);
	return hash.digest("hex");
};

const installing = new Set<string>();

export class Tools {
	private statusCache?: { at: number; value: Record<string, boolean> };

	constructor(
		readonly store: Store,
		readonly artifacts: Artifact[],
		private readonly rename = renameSync,
		private readonly write: typeof Bun.write = Bun.write,
	) {}

	private dir() {
		return join(this.store.root, "tools");
	}

	private lock(id: string): () => void {
		this.artifact(id);
		mkdirSync(this.dir(), { recursive: true });
		const lock = join(this.dir(), `${id}.lock`);
		try {
			mkdirSync(lock);
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code === "EEXIST")
				throw new Error(`${id} is already installing or in use`);
			throw e;
		}
		return () => rmSync(lock, { recursive: true, force: true });
	}

	use(id: string): () => void {
		const release = this.lock(id);
		const lease = join(this.dir(), `${id}.use-${crypto.randomUUID()}`);
		try {
			this.path(id);
			mkdirSync(lease);
		} finally {
			release();
		}
		return () => rmSync(lease, { recursive: true, force: true });
	}

	remove(id: string) {
		const release = this.lock(id);
		try {
			this.assertUnused(id);
			rmSync(join(this.dir(), id), { recursive: true, force: true });
			this.statusCache = undefined;
		} finally {
			release();
		}
	}

	private assertUnused(id: string) {
		if (readdirSync(this.dir()).some((n) => n.startsWith(`${id}.use-`)))
			throw new Error(`${id} is in use`);
	}

	private artifact(id: string) {
		const a = this.artifacts.find((item) => item.id === id);
		if (!a || !/^[a-f0-9]{64}$/.test(a.sha256))
			throw new Error(`Missing verified manifest for ${id}`);
		if (!safeEntry(a.entry)) throw new Error(`Unsafe entry for ${id}`);
		return a;
	}

	path(id: string): string {
		const a = this.artifact(id);
		const found = this.artifacts
			.filter((item) => item.sha256 === a.sha256)
			.map((item) => join(this.dir(), item.id, a.entry))
			.find((p) => this.complete(a, p));
		if (!found) throw new Error(`Install ${id} in first-run setup`);
		return found;
	}

	private complete(a: Artifact, entry: string) {
		if (!existsSync(entry) || !statSync(entry).isFile()) return false;
		if (!a.id.startsWith("speech-")) return true;
		return ["encoder", "decoder", "joiner"].every((n) => {
			const p = join(dirname(entry), `${n}.int8.onnx`);
			return existsSync(p) && statSync(p).isFile() && statSync(p).size > 0;
		});
	}

	status(): Record<string, boolean> {
		const now = Date.now();
		if (this.statusCache && now - this.statusCache.at < 15000)
			return this.statusCache.value;
		const value = Object.fromEntries(
			this.artifacts.map((a) => {
				try {
					this.path(a.id);
					return [a.id, true];
				} catch {
					return [a.id, false];
				}
			}),
		);
		this.statusCache = { at: now, value };
		return value;
	}

	private async download(
		a: Artifact,
		part: string,
		signal?: AbortSignal,
		onProgress?: (bytes: number, total: number) => void,
	) {
		if (existsSync(part) && (await sha256(part)) === a.sha256) return;
		const res = await fetch(a.url, { signal });
		if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`);
		const total = Number(res.headers.get("content-length") ?? 0);
		let got = 0;
		const track = new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, ctrl) {
				got += chunk.length;
				onProgress?.(got, total);
				ctrl.enqueue(chunk);
			},
		});
		await pipeline(
			Readable.fromWeb(res.body.pipeThrough(track) as never),
			createWriteStream(part),
		);
		signal?.throwIfAborted();
		if ((await sha256(part)) !== a.sha256) {
			rmSync(part, { force: true });
			throw new Error(`Checksum failed for ${a.id}; no files installed`);
		}
	}

	private async extract(a: Artifact, part: string, stage: string, signal?: AbortSignal) {
		mkdirSync(stage, { recursive: true });
		if (a.archive === "raw") {
			mkdirSync(join(stage, a.entry, ".."), { recursive: true });
			await this.write(join(stage, a.entry), Bun.file(part));
			return;
		}
		const zip = a.archive === "zip";
		const isWin = process.platform === "win32";
		const tarBin = isWin ? "tar" : "/usr/bin/tar";
		// Windows 10/11 ships bsdtar (`tar`), which extracts .zip, .tar.gz, and .tar.bz2 natively.
		const useUnzip = zip && !isWin;
		const list = await run(
			useUnzip ? ["/usr/bin/unzip", "-Z1", part] : [tarBin, "-tf", part],
			{ signal },
		);
		if (list.stdout.split(/\r?\n/).some((e) => e && !safeEntry(e)))
			throw new Error("Archive contains unsafe paths");
		const verb = await run(
			useUnzip ? ["/usr/bin/zipinfo", "-l", part] : [tarBin, "-tvf", part],
			{ signal },
		);
		if (verb.stdout.split(/\r?\n/).some((l) => /^[lh]/.test(l)))
			throw new Error("Archive contains links");
		await run(
			useUnzip
				? ["/usr/bin/unzip", "-q", part, "-d", stage]
				: [tarBin, "-xf", part, "-C", stage],
			{ signal },
		);
	}

	readonly installs = new Map<string, InstallState>();

	/* install() with progress for the UI. Updates bump an internal setting so the change poller refreshes the renderer. */
	async installTracked(id: string, signal?: AbortSignal) {
		let last = 0;
		const update = (state: InstallState, force = false) => {
			this.installs.set(id, state);
			const now = Date.now();
			if (!force && now - last < 400) return;
			last = now;
			this.store.set("internal.installTick", now);
		};
		update({ stage: "download", bytes: 0, total: 0, error: "" }, true);
		try {
			await this.install(id, signal, (bytes, total) =>
				update({
					stage: total && bytes >= total ? "install" : "download",
					bytes,
					total,
					error: "",
				}),
			);
			this.installs.delete(id);
			this.store.set("internal.installTick", Date.now());
		} catch (error) {
			const current = this.installs.get(id);
			update(
				{
					stage: "failed",
					bytes: current?.bytes ?? 0,
					total: current?.total ?? 0,
					error: describeError(error),
				},
				true,
			);
			throw error;
		}
	}

	async install(
		id: string,
		signal?: AbortSignal,
		onProgress?: (bytes: number, total: number) => void,
	) {
		const dest = resolve(this.dir(), id);
		if (installing.has(dest)) throw new Error(`${id} is already installing`);
		const a = this.artifact(id);
		const stage = `${dest}.installing`;
		const prev = `${dest}.previous`;
		const part = join(this.store.root, "tmp", `${id}.part`);
		const release = this.lock(id);
		installing.add(dest);
		try {
			signal?.throwIfAborted();
			this.assertUnused(id);
			if (!existsSync(dest) && existsSync(prev)) this.rename(prev, dest);
			await this.download(a, part, signal, onProgress);
			rmSync(stage, { recursive: true, force: true });
			await this.extract(a, part, stage, signal);
			const exe = resolve(stage, a.entry);
			if (!exe.startsWith(resolve(stage) + sep) || !this.complete(a, exe))
				throw new Error(`Expected ${id} entry missing`);
			if (process.platform !== "win32") await run(["/bin/chmod", "+x", exe], { signal });
			await this.write(join(stage, "artifact.json"), JSON.stringify(a, null, 2));
			signal?.throwIfAborted();
			rmSync(prev, { recursive: true, force: true });
			const replacing = existsSync(dest);
			if (replacing) this.rename(dest, prev);
			try {
				this.rename(stage, dest);
			} catch (e) {
				if (replacing) this.rename(prev, dest);
				throw e;
			}
			rmSync(prev, { recursive: true, force: true });
			rmSync(part, { force: true });
			this.statusCache = undefined;
		} finally {
			try {
				rmSync(stage, { recursive: true, force: true });
			} finally {
				installing.delete(dest);
				release();
			}
		}
	}
}
