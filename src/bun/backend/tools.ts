import { createHash } from "node:crypto";
import {
	createReadStream,
	readdirSync,
	createWriteStream,
	existsSync,
	mkdirSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { join, resolve, sep, dirname } from "node:path";
import { pathToFileURL } from "node:url";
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
export async function loadManifest(path: string): Promise<Artifact[]> {
	const artifacts = (await Bun.file(path).json()) as Artifact[];
	return artifacts.map((artifact) => {
		if (!artifact.url.startsWith("bundle:")) return artifact;
		const name = artifact.url.slice(7);
		if (!safeEntry(name)) throw new Error("Unsafe bundled artifact path");
		return { ...artifact, url: pathToFileURL(join(dirname(path), "tools", name)).href };
	});
}
interface DownloadMetadata {
	url: string;
	etag: string;
}
export function safeEntry(entry: string): boolean {
	return (
		!entry.startsWith("/") &&
		!/^[a-z]:/i.test(entry) &&
		!entry.split(/[\\/]/).some((s) => s === "..") &&
		!entry.includes("\0")
	);
}
export async function sha256(path: string): Promise<string> {
	const hash = createHash("sha256");
	for await (const bytes of createReadStream(path)) hash.update(bytes);
	return hash.digest("hex");
}
const installingArtifacts = new Set<string>();
export class Tools {
	constructor(
		readonly store: Store,
		readonly artifacts: Artifact[],
		private readonly rename = renameSync,
		private readonly write: typeof Bun.write = Bun.write,
	) {}

	private lock(id: string): () => void {
		this.artifact(id);
		const folder = join(this.store.root, "tools");
		mkdirSync(folder, { recursive: true });
		const lock = join(folder, `${id}.lock`);
		try {
			mkdirSync(lock);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "EEXIST")
				throw new Error(`${id} is already installing or in use`);
			throw error;
		}
		return () => rmSync(lock, { recursive: true, force: true });
	}
	use(id: string): () => void {
		const release = this.lock(id);
		const lease = join(this.store.root, "tools", `${id}.use-${crypto.randomUUID()}`);
		try {
			this.path(id);
			mkdirSync(lease);
		} finally {
			release();
		}
		return () => rmSync(lease, { recursive: true, force: true });
	}
	remove(id: string): void {
		const release = this.lock(id);
		try {
			this.assertUnused(id);
			rmSync(join(this.store.root, "tools", id), { recursive: true, force: true });
		} finally {
			release();
		}
	}
	private assertUnused(id: string): void {
		if (
			readdirSync(join(this.store.root, "tools")).some((name) =>
				name.startsWith(`${id}.use-`),
			)
		)
			throw new Error(`${id} is in use`);
	}
	private artifact(id: string): Artifact {
		const artifact = this.artifacts.find((item) => item.id === id);
		if (!artifact || !/^[a-f0-9]{64}$/.test(artifact.sha256))
			throw new Error(`Missing verified manifest for ${id}`);
		if (!safeEntry(artifact.entry)) throw new Error(`Unsafe entry for ${id}`);
		return artifact;
	}
	path(id: string): string {
		const artifact = this.artifact(id);
		const siblings = this.artifacts.filter((item) => item.sha256 === artifact.sha256);
		const path = siblings
			.map((item) => join(this.store.root, "tools", item.id, artifact.entry))
			.find((candidate) => this.complete(artifact, candidate));
		if (!path) throw new Error(`Install ${id} in first-run setup`);
		return path;
	}
	private complete(artifact: Artifact, entry: string): boolean {
		if (!existsSync(entry) || !statSync(entry).isFile()) return false;
		if (!artifact.id.startsWith("speech-")) return true;
		return ["encoder", "decoder", "joiner"].every((name) => {
			const path = join(dirname(entry), `${name}.int8.onnx`);
			return existsSync(path) && statSync(path).isFile() && statSync(path).size > 0;
		});
	}

	status(): Record<string, boolean> {
		return Object.fromEntries(
			this.artifacts.map((artifact) => {
				try {
					this.path(artifact.id);
					return [artifact.id, true];
				} catch {
					return [artifact.id, false];
				}
			}),
		);
	}

	private async download(
		artifact: Artifact,
		part: string,
		signal?: AbortSignal,
		onProgress?: (bytes: number, total: number) => void,
	): Promise<void> {
		if (existsSync(part) && (await sha256(part)) === artifact.sha256) return;
		const metadataPath = part + ".json";
		let size = existsSync(part) ? statSync(part).size : 0;
		let metadata: DownloadMetadata | undefined;
		try {
			metadata = (await Bun.file(metadataPath).json()) as DownloadMetadata;
		} catch {}
		if (metadata?.url !== artifact.url || !metadata.etag) size = 0;
		const request = (offset: number) =>
			fetch(artifact.url, {
				headers: offset ? { Range: `bytes=${offset}-`, "If-Range": metadata!.etag } : {},
				signal,
			});
		let response = await request(size);
		if (response.status === 416) {
			await response.body?.cancel();
			response = await request(0);
			size = 0;
		}
		if (!response.ok || !response.body)
			throw new Error(`Download failed: HTTP ${response.status}`);
		if (response.status === 206) {
			const range = response.headers
				.get("content-range")
				?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
			if (
				!range ||
				Number(range[1]) !== size ||
				(size && response.headers.get("etag") !== metadata?.etag)
			) {
				await response.body.cancel();
				response = await request(0);
				size = 0;
				if (response.status !== 200 || !response.body)
					throw new Error("Server returned an inconsistent partial download");
			}
		} else size = 0;
		await this.write(
			metadataPath,
			JSON.stringify({ url: artifact.url, etag: response.headers.get("etag") ?? "" }),
		);
		const total = size + Number(response.headers.get("content-length") ?? 0);
		let downloaded = size;
		const progress = new TransformStream<Uint8Array, Uint8Array>({
			transform(bytes, controller) {
				downloaded += bytes.length;
				onProgress?.(downloaded, total);
				controller.enqueue(bytes);
			},
		});
		await pipeline(
			Readable.fromWeb(response.body!.pipeThrough(progress) as never),
			createWriteStream(part, { flags: size ? "a" : "w" }),
		);
		signal?.throwIfAborted();
		if ((await sha256(part)) !== artifact.sha256) {
			rmSync(part, { force: true });
			rmSync(metadataPath, { force: true });
			throw new Error(`Checksum failed for ${artifact.id}; no files installed`);
		}
	}
	private async extract(
		artifact: Artifact,
		part: string,
		stage: string,
		signal?: AbortSignal,
	): Promise<void> {
		mkdirSync(stage, { recursive: true });
		if (artifact.archive === "raw") {
			mkdirSync(join(stage, artifact.entry, ".."), { recursive: true });
			await this.write(join(stage, artifact.entry), Bun.file(part));
			return;
		}
		const zipped = artifact.archive === "zip";
		const listing = await run(
			zipped ? ["/usr/bin/unzip", "-Z1", part] : ["/usr/bin/tar", "-tf", part],
			{ signal },
		);
		if (listing.stdout.split("\n").some((entry) => entry && !safeEntry(entry)))
			throw new Error("Archive contains unsafe paths");
		const verbose = await run(
			zipped ? ["/usr/bin/zipinfo", "-l", part] : ["/usr/bin/tar", "-tvf", part],
			{ signal },
		);
		if (verbose.stdout.split("\n").some((line) => /^[lh]/.test(line)))
			throw new Error("Archive contains links");
		await run(
			zipped
				? ["/usr/bin/unzip", "-q", part, "-d", stage]
				: ["/usr/bin/tar", "-xf", part, "-C", stage],
			{ signal },
		);
	}
	private promote(stage: string, destination: string): void {
		const previous = destination + ".previous";
		if (existsSync(previous) && !existsSync(destination))
			this.rename(previous, destination);
		if (existsSync(previous)) rmSync(previous, { recursive: true, force: true });
		const replacing = existsSync(destination);
		if (replacing) this.rename(destination, previous);
		try {
			this.rename(stage, destination);
		} catch (error) {
			if (replacing) this.rename(previous, destination);
			throw error;
		}
		rmSync(previous, { recursive: true, force: true });
	}
	async install(
		id: string,
		signal?: AbortSignal,
		onProgress?: (bytes: number, total: number) => void,
	): Promise<void> {
		const installKey = resolve(this.store.root, "tools", id);
		if (installingArtifacts.has(installKey))
			throw new Error(`${id} is already installing`);
		const artifact = this.artifact(id);
		const destination = join(this.store.root, "tools", id);
		const stage = destination + ".installing";
		const part = join(this.store.root, "tmp", `${id}.part`);
		const release = this.lock(id);
		installingArtifacts.add(installKey);
		try {
			signal?.throwIfAborted();
			this.assertUnused(id);
			if (!existsSync(destination) && existsSync(destination + ".previous"))
				this.rename(destination + ".previous", destination);
			await this.download(artifact, part, signal, onProgress);
			rmSync(stage, { recursive: true, force: true });
			await this.extract(artifact, part, stage, signal);
			const executable = resolve(stage, artifact.entry);
			if (
				!executable.startsWith(resolve(stage) + sep) ||
				!this.complete(artifact, executable)
			)
				throw new Error(`Expected ${id} entry missing`);
			await run(["/bin/chmod", "+x", executable], { signal });
			await this.write(join(stage, "artifact.json"), JSON.stringify(artifact, null, 2));
			signal?.throwIfAborted();
			this.promote(stage, destination);
			rmSync(part, { force: true });
			rmSync(part + ".json", { force: true });
		} finally {
			try {
				rmSync(stage, { recursive: true, force: true });
			} finally {
				installingArtifacts.delete(installKey);
				release();
			}
		}
	}
}
