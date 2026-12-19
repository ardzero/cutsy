import { test, expect } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, renameSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Tools, safeEntry, type Artifact } from "../src/bun/backend/tools";
import { run } from "../src/bun/backend/process";
const payload = "#!/bin/sh\necho verified\n";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
async function fixture(mode: string, partial?: string) {
	const root = mkdtempSync(join(tmpdir(), "cutsy-tool-"));
	const store = new Store(root);
	const requests: string[] = [];
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			const range = request.headers.get("range") ?? "";
			requests.push(range);
			if (mode === "416" && range) return new Response(null, { status: 416 });
			if (mode === "slow")
				return new Response(
					new ReadableStream({
						start(c) {
							c.enqueue(new TextEncoder().encode(payload.slice(0, 2)));
							const t = setTimeout(() => {
								try {
									c.enqueue(new TextEncoder().encode(payload.slice(2)));
									c.close();
								} catch {}
							}, 100);
							t.unref();
						},
					}),
					{ headers: { ETag: '"v1"' } },
				);
			if (range && mode !== "ignore") {
				const offset = Number(range.match(/\d+/)?.[0] ?? 0);
				return new Response(payload.slice(offset), {
					status: 206,
					headers: {
						ETag: mode === "changed" ? '"v2"' : '"v1"',
						"Content-Range": `bytes ${offset}-${payload.length - 1}/${payload.length}`,
					},
				});
			}
			return new Response(payload, { headers: { ETag: '"v1"' } });
		},
	});
	const artifact: Artifact = {
		id: "fixture",
		version: "1",
		url: `http://127.0.0.1:${server.port}/tool`,
		sha256: hash(payload),
		archive: "raw",
		entry: "bin/tool",
		license: "MIT",
		source: "fixture",
	};
	if (partial !== undefined) {
		await Bun.write(join(root, "tmp/fixture.part"), partial);
		await Bun.write(
			join(root, "tmp/fixture.part.json"),
			JSON.stringify({ url: artifact.url, etag: '"v1"' }),
		);
	}
	return {
		root,
		store,
		server,
		requests,
		artifact,
		cleanup() {
			server.stop(true);
			store.close();
			rmSync(root, { recursive: true, force: true });
		},
	};
}
for (const mode of ["resume", "ignore", "416", "changed"]) {
	test(`installer handles ${mode}`, async () => {
		const f = await fixture(mode, payload.slice(0, 8));
		try {
			const tools = new Tools(f.store, [f.artifact]);
			await tools.install("fixture");
			expect(await Bun.file(tools.path("fixture")).text()).toBe(payload);
			expect(f.requests[0]).toBe("bytes=8-");
			if (mode === "416" || mode === "changed") expect(f.requests).toHaveLength(2);
		} finally {
			f.cleanup();
		}
	});
}
test("complete partial installs offline without requesting a bad range", async () => {
	const f = await fixture("416", payload);
	try {
		await new Tools(f.store, [f.artifact]).install("fixture");
		expect(f.requests).toHaveLength(0);
	} finally {
		f.cleanup();
	}
});
test("checksum mismatch never promotes output", async () => {
	const f = await fixture("ignore");
	try {
		f.artifact.sha256 = "0".repeat(64);
		await expect(new Tools(f.store, [f.artifact]).install("fixture")).rejects.toThrow(
			"Checksum",
		);
		expect(existsSync(join(f.root, "tools/fixture"))).toBe(false);
	} finally {
		f.cleanup();
	}
});
test("cancellation leaves no installation", async () => {
	const f = await fixture("slow");
	try {
		const controller = new AbortController();
		setTimeout(() => controller.abort(), 10);
		await expect(
			new Tools(f.store, [f.artifact]).install("fixture", controller.signal),
		).rejects.toThrow();
		expect(existsSync(join(f.root, "tools/fixture"))).toBe(false);
	} finally {
		f.cleanup();
	}
});
test("replacement rollback preserves previous executable", async () => {
	const f = await fixture("ignore");
	try {
		const destination = join(f.root, "tools/fixture");
		mkdirSync(destination, { recursive: true });
		await Bun.write(join(destination, "old"), "keep");
		const tools = new Tools(f.store, [f.artifact], (from, to) => {
			if (String(from).endsWith(".installing"))
				throw new Error("simulated promotion failure");
			renameSync(from, to);
		});
		await expect(tools.install("fixture")).rejects.toThrow("promotion failure");
		expect(await Bun.file(join(destination, "old")).text()).toBe("keep");
	} finally {
		f.cleanup();
	}
});
test("traversal and drive paths are rejected", () => {
	for (const entry of ["../x", "/etc/x", "a/../../x", "C:\\x", "a\\..\\x"])
		expect(safeEntry(entry)).toBe(false);
	expect(safeEntry("safe/bin/tool")).toBe(true);
});
test("tar traversal is rejected before extraction", async () => {
	const f = await fixture("ignore");
	try {
		const tar = join(f.root, "unsafe.tar.gz");
		await Bun.write(join(f.root, "payload"), "unsafe");
		await run([
			"/usr/bin/tar",
			"-czf",
			tar,
			"-s",
			",payload,../escaped,",
			"-C",
			f.root,
			"payload",
		]);
		const bytes = await Bun.file(tar).bytes();
		f.artifact.archive = "tar.gz";
		f.artifact.sha256 = createHash("sha256").update(bytes).digest("hex");
		await Bun.write(join(f.root, "tmp/fixture.part"), bytes);
		await expect(new Tools(f.store, [f.artifact]).install("fixture")).rejects.toThrow(
			"unsafe",
		);
		expect(existsSync(join(f.root, "escaped"))).toBe(false);
	} finally {
		f.cleanup();
	}
});

test("concurrent installer instances cannot share staging or partial files", async () => {
	const f = await fixture("slow");
	try {
		const first = new Tools(f.store, [f.artifact]);
		const second = new Tools(f.store, [f.artifact]);
		const pending = first.install("fixture");
		await expect(second.install("fixture")).rejects.toThrow("already installing");
		await pending;
		expect(await Bun.file(first.path("fixture")).text()).toBe(payload);
	} finally {
		f.cleanup();
	}
});

test("speech model readiness requires all three nonempty model parts", async () => {
	const f = await fixture("resume");
	try {
		const artifact = { ...f.artifact, id: "speech-ar", entry: "model/tokens.txt" };
		const tools = new Tools(f.store, [artifact]);
		const folder = join(f.store.root, "tools", "speech-ar", "model");
		mkdirSync(folder, { recursive: true });
		await Bun.write(join(folder, "tokens.txt"), "tokens");
		expect(() => tools.path("speech-ar")).toThrow("Install");
		for (const name of ["encoder", "decoder", "joiner"])
			await Bun.write(join(folder, `${name}.int8.onnx`), "fixture");
		expect(tools.path("speech-ar")).toBe(join(folder, "tokens.txt"));
	} finally {
		f.cleanup();
	}
});

test("cross-process lock refuses install before any download", async () => {
	const f = await fixture("resume");
	try {
		mkdirSync(join(f.root, "tools/fixture.lock"), { recursive: true });
		const child = Bun.spawn(
			[
				process.execPath,
				"-e",
				`import { Tools } from ${JSON.stringify(join(process.cwd(), "src/bun/backend/tools.ts"))}; const tools = new Tools({root: ${JSON.stringify(f.root)}} as never, [${JSON.stringify(f.artifact)}]); try { await tools.install("fixture"); process.exit(2); } catch (error) { if (!String(error).includes("already installing")) throw error; }`,
			],
			{ stdout: "pipe", stderr: "pipe" },
		);
		expect(await child.exited).toBe(0);
		expect(f.requests).toHaveLength(0);
	} finally {
		f.cleanup();
	}
});

test("model removal refuses an active lease then succeeds after release", async () => {
	const f = await fixture("resume");
	try {
		const tools = new Tools(f.store, [f.artifact]);
		await tools.install("fixture");
		const release = tools.use("fixture");
		expect(() => new Tools(f.store, [f.artifact]).remove("fixture")).toThrow("in use");
		expect(tools.status().fixture).toBe(true);
		release();
		tools.remove("fixture");
		expect(tools.status().fixture).toBe(false);
	} finally {
		f.cleanup();
	}
});

test("injected disk-full promotion retains previous installation", async () => {
	const f = await fixture("resume");
	try {
		await new Tools(f.store, [f.artifact]).install("fixture");
		const tools = new Tools(f.store, [f.artifact], (from, to) => {
			if (String(from).endsWith(".installing"))
				throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
			renameSync(from, to);
		});
		await expect(tools.install("fixture")).rejects.toThrow("disk full");
		expect(await Bun.file(tools.path("fixture")).text()).toBe(payload);
		expect(existsSync(join(f.root, "tools/fixture.lock"))).toBe(false);
	} finally {
		f.cleanup();
	}
});

test("injected ENOSPC during staged metadata write preserves installed tool", async () => {
	const f = await fixture("resume");
	try {
		await new Tools(f.store, [f.artifact]).install("fixture");
		const write = (async (path: Parameters<typeof Bun.write>[0], ...args: unknown[]) => {
			if (String(path).endsWith("artifact.json"))
				throw Object.assign(new Error("disk full write"), { code: "ENOSPC" });
			return (Bun.write as (...params: unknown[]) => ReturnType<typeof Bun.write>)(
				path,
				...args,
			);
		}) as typeof Bun.write;
		const tools = new Tools(f.store, [f.artifact], renameSync, write);
		await expect(tools.install("fixture")).rejects.toThrow("disk full write");
		expect(await Bun.file(tools.path("fixture")).text()).toBe(payload);
		expect(existsSync(join(f.root, "tools/fixture.installing"))).toBe(false);
	} finally {
		f.cleanup();
	}
});
