import { createHash } from "node:crypto";
import {
	createReadStream,
	createWriteStream,
	existsSync,
	mkdirSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { join, resolve, sep } from "node:path";
import { run } from "./process";
import type { Store } from "./store";
export interface Artifact {
	id: string;
	version: string;
	url: string;
	sha256: string;
	archive: "tar.bz2" | "tar.gz" | "zip" | "raw";
	entry: string;
	license: string;
	source: string;
}
export function safeEntry(entry: string) {
	return (
		!entry.startsWith("/") &&
		!entry.split(/[\\/]/).some((s) => s === "..") &&
		!entry.includes("\0")
	);
}
export async function sha256(path: string) {
	const hash = createHash("sha256");
	for await (const b of createReadStream(path)) hash.update(b);
	return hash.digest("hex");
}
export class Tools {
	constructor(
		readonly store: Store,
		readonly artifacts: Artifact[],
	) {}
	path(id: string): string {
		const a = this.artifacts.find((a) => a.id === id);
		if (!a) throw new Error(`No pinned ${id} artifact for this platform`);
		const p = join(this.store.root, "tools", id, a.entry);
		if (!existsSync(p)) throw new Error(`Install ${id} in first-run setup`);
		return p;
	}
	status() {
		return Object.fromEntries(
			this.artifacts.map((a) => [
				a.id,
				existsSync(join(this.store.root, "tools", a.id, a.entry)),
			]),
		);
	}
	async install(
		id: string,
		signal?: AbortSignal,
		onProgress?: (bytes: number, total: number) => void,
	) {
		const a = this.artifacts.find((x) => x.id === id);
		if (!a || !/^[a-f0-9]{64}$/.test(a.sha256))
			throw new Error(`Missing verified manifest for ${id}`);
		const dest = join(this.store.root, "tools", id),
			part = join(this.store.root, "tmp", `${id}.part`),
			meta = part + ".json";
		let size = existsSync(part) ? statSync(part).size : 0;
		let etag = "";
		if (existsSync(meta)) {
			const old = (await Bun.file(meta).json()) as { url: string; etag: string };
			if (old.url === a.url) etag = old.etag;
			else size = 0;
		}
		if (size && !etag) {
			rmSync(part, { force: true });
			size = 0;
		}
		const r = await fetch(a.url, {
			headers: size ? { Range: `bytes=${size}-`, "If-Range": etag } : {},
			signal,
		});
		if (!r.ok || !r.body) throw new Error(`Download failed: HTTP ${r.status}`);
		if (r.status !== 206) size = 0;
		await Bun.write(
			meta,
			JSON.stringify({ url: a.url, etag: r.headers.get("etag") ?? "" }),
		);
		const total = size + Number(r.headers.get("content-length") ?? 0);
		let got = size;
		const stream = new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, c) {
				got += chunk.length;
				onProgress?.(got, total);
				c.enqueue(chunk);
			},
		});
		await pipeline(
			Readable.fromWeb(r.body.pipeThrough(stream) as never),
			createWriteStream(part, { flags: size ? "a" : "w" }),
		);
		signal?.throwIfAborted();
		if ((await sha256(part)) !== a.sha256) {
			rmSync(part, { force: true });
			throw new Error(`Checksum failed for ${id}; no files installed`);
		}
		const stage = dest + ".installing";
		rmSync(stage, { recursive: true, force: true });
		mkdirSync(stage, { recursive: true });
		if (a.archive === "raw") {
			await Bun.write(join(stage, a.entry), Bun.file(part));
		} else {
			const listing = await run(
				a.archive === "zip"
					? ["/usr/bin/unzip", "-Z1", part]
					: ["/usr/bin/tar", "-tf", part],
				{ signal },
			);
			if (listing.stdout.split("\n").some((e) => e && !safeEntry(e)))
				throw new Error("Archive contains unsafe paths");
			if (a.archive !== "zip") {
				const verbose = await run(["/usr/bin/tar", "-tvf", part], { signal });
				if (verbose.stdout.split("\n").some((l) => /^[lh]/.test(l)))
					throw new Error("Archive contains links");
			}
			await run(
				a.archive === "zip"
					? ["/usr/bin/unzip", "-q", part, "-d", stage]
					: ["/usr/bin/tar", "-xf", part, "-C", stage],
				{ signal },
			);
		}
		const executable = resolve(stage, a.entry);
		if (!executable.startsWith(resolve(stage) + sep) || !existsSync(executable))
			throw new Error(`Expected ${id} entry missing`);
		await run(["/bin/chmod", "+x", executable]);
		if (existsSync(dest)) renameSync(dest, dest + `.previous-${Date.now()}`);
		renameSync(stage, dest);
		await Bun.write(join(dest, "artifact.json"), JSON.stringify(a, null, 2));
		rmSync(part, { force: true });
		rmSync(meta, { force: true });
	}
}
