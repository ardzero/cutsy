import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { JobResponse } from "../src/shared/jobs";
import type { AppRPC } from "../src/shared/rpc";
import { startAssetServer } from "../src/bun/backend/assets";
import { publicResult } from "../src/bun/backend/jobs";
import { AppService } from "../src/bun/backend/service";
import { defaultDataRoot, startStorage } from "../src/bun/backend/storage";
import { Store } from "../src/bun/backend/store";
import { Tools, loadManifest } from "../src/bun/backend/tools";

type BunRequests = AppRPC["bun"]["requests"];
type RequestHandlers = {
	[K in keyof BunRequests]: (
		params: BunRequests[K]["params"],
	) => Promise<BunRequests[K]["response"]> | BunRequests[K]["response"];
};

const repoRoot = resolve(import.meta.dir, "..");
const defaultRoot = defaultDataRoot();
const choiceFile = join(dirname(defaultRoot), "cutsy-storage.json");
process.env.CUTSY_STORAGE_FILE = choiceFile;
const root = process.env.CUTSY_DATA ?? startStorage(defaultRoot, choiceFile);
mkdirSync(root, { recursive: true });
const store = new Store(root);
store.recover();

for (const [sub, glob] of [
	["fonts", "*.ttf"],
	["emoji", "*.png"],
] as const) {
	mkdirSync(join(root, sub), { recursive: true });
	const assetDir = join(repoRoot, "assets", sub);
	if (!existsSync(assetDir)) continue;
	for await (const file of new Bun.Glob(glob).scan(assetDir)) {
		const target = join(root, sub, file);
		if (!existsSync(target)) copyFileSync(join(assetDir, file), target);
	}
}

const manifest = join(repoRoot, "assets", "tool-manifest.json");
const tools = new Tools(store, await loadManifest(manifest));
const service = new AppService(store, tools, {
	pickFiles: async () => [],
	pickFolder: async () => null,
	openPath: (path) => {
		const cmd =
			process.platform === "darwin"
				? ["open", path]
				: process.platform === "win32"
					? ["cmd", "/c", "start", "", path]
					: ["xdg-open", path];
		Bun.spawn(cmd, { windowsHide: true });
		return true;
	},
});
const media = startAssetServer(store);

const handlers: RequestHandlers = {
	dropChunk: (c) => service.imports.dropChunk(c),
	snapshot: () => service.snapshot(),
	campaign: (p) => service.campaign(p),
	creator: (p) => service.creator(p),
	discovery: (p) => service.discovery(p),
	profile: (p) => service.profile(p),
	jobs: (p) => publicResult(service.jobs.handle(p)) as JobResponse,
	maintenance: (p) => service.maintenance.handle(p),
	clipDescription: (p) => service.clipDescription(p),
	templateCatalog: async () => ({
		...service.templates.all(),
		sample_cam: await service.styleSample.sampleCam(),
		sample_v: service.styleSample.version(),
	}),
	action: (p) => service.action(p),
	mediaUrl: ({ id, source, thumbnail, style }) =>
		media.url(style ? "style" : thumbnail ? "thumbnail" : source ? "source" : "clip", id),
};

const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();
const encoder = new TextEncoder();
const broadcast = () => {
	const payload = encoder.encode("data: changed\n\n");
	for (const client of clients) {
		try {
			client.enqueue(payload);
		} catch {
			clients.delete(client);
		}
	}
};

const revision = store.db.query<{ value: string }, []>(
	"SELECT total_changes() || ':' || data_version AS value FROM pragma_data_version",
);
let prevRev = revision.get()?.value;
const changes = setInterval(() => {
	const cur = revision.get()?.value;
	if (cur === prevRev) return;
	prevRev = cur;
	broadcast();
}, 1000);

const worker = Bun.spawn(
	[process.execPath, join(repoRoot, "src", "worker", "index.ts")],
	{
		env: { ...process.env, CUTSY_DATA: root, CUTSY_MANIFEST: manifest },
		stdout: "inherit",
		stderr: "inherit",
		windowsHide: true,
	},
);
service.maintenance.alertRuntime.start();
service.profiles.start(store);
service.discover.start();

const port = Number(process.env.CUTSY_DEV_PORT ?? 4174);
const server = Bun.serve({
	hostname: "127.0.0.1",
	port,
	async fetch(request) {
		const url = new URL(request.url);
		if (request.method === "GET" && url.pathname === "/__cutsy/events") {
			let controllerRef: ReadableStreamDefaultController<Uint8Array> | undefined;
			const stream = new ReadableStream<Uint8Array>({
				start(controller) {
					controllerRef = controller;
					clients.add(controller);
					controller.enqueue(encoder.encode(": connected\n\n"));
				},
				cancel() {
					if (controllerRef) clients.delete(controllerRef);
				},
			});
			request.signal.addEventListener("abort", () => {
				if (controllerRef) clients.delete(controllerRef);
			});
			return new Response(stream, {
				headers: {
					"Content-Type": "text/event-stream",
					"Cache-Control": "no-cache",
					Connection: "keep-alive",
				},
			});
		}
		if (request.method === "POST" && url.pathname.startsWith("/__cutsy/")) {
			const method = url.pathname.slice("/__cutsy/".length) as keyof RequestHandlers;
			const handler = handlers[method] as
				| ((input: unknown) => Promise<unknown> | unknown)
				| undefined;
			if (!handler)
				return Response.json(
					{ ok: false, error: `Unknown method: ${method}` },
					{ status: 404 },
				);
			try {
				const body = await request.json();
				const data = await handler(body === null ? undefined : body);
				return Response.json({ ok: true, data });
			} catch (error) {
				return Response.json({
					ok: false,
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		return new Response("Not found", { status: 404 });
	},
});

console.log(`[cutsy-dev] backend bridge listening on http://127.0.0.1:${server.port}`);

let stopped = false;
const stop = async () => {
	if (stopped) return;
	stopped = true;
	clearInterval(changes);
	service.imports.discardDrops();
	service.maintenance.alertRuntime.stop();
	service.profiles.stop();
	service.discover.stop();
	void server.stop(true);
	void media.server.stop(true);
	worker.kill("SIGTERM");
	await Promise.race([worker.exited, Bun.sleep(3000)]);
	process.exit(0);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
