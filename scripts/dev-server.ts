import { join, resolve } from "node:path";
import { startRuntime, type RPCHandlers } from "../src/bun/backend/service";
import { errorText } from "../src/bun/backend/util";

const repoRoot = resolve(import.meta.dir, "..");
const { media, handlers, worker, watchChanges, stopServices } = await startRuntime({
	assetsDir: join(repoRoot, "assets"),
	workerEntry: join(repoRoot, "src", "worker", "index.ts"),
	native: {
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
		},
	},
});

const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();
const encoder = new TextEncoder();
watchChanges(() => {
	const payload = encoder.encode("data: changed\n\n");
	for (const client of clients) {
		try {
			client.enqueue(payload);
		} catch {
			clients.delete(client);
		}
	}
});

const server = Bun.serve({
	hostname: "127.0.0.1",
	port: Number(process.env.CUTSY_DEV_PORT ?? 4174),
	async fetch(request) {
		const url = new URL(request.url);
		if (request.method === "GET" && url.pathname === "/__cutsy/events") {
			let ref: ReadableStreamDefaultController<Uint8Array> | undefined;
			const stream = new ReadableStream<Uint8Array>({
				start(controller) {
					ref = controller;
					clients.add(controller);
					controller.enqueue(encoder.encode(": connected\n\n"));
				},
				cancel() {
					if (ref) clients.delete(ref);
				},
			});
			request.signal.addEventListener("abort", () => ref && clients.delete(ref));
			return new Response(stream, {
				headers: {
					"Content-Type": "text/event-stream",
					"Cache-Control": "no-cache",
					Connection: "keep-alive",
				},
			});
		}
		if (request.method === "POST" && url.pathname.startsWith("/__cutsy/")) {
			const method = url.pathname.slice("/__cutsy/".length) as keyof RPCHandlers;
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
				return Response.json({
					ok: true,
					data: await handler(body === null ? undefined : body),
				});
			} catch (error) {
				return Response.json({ ok: false, error: errorText(error) });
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
	stopServices();
	void server.stop(true);
	void media.server.stop(true);
	worker.kill("SIGTERM");
	await Promise.race([worker.exited, Bun.sleep(3000)]);
	process.exit(0);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
