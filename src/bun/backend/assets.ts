import { leaseMedia } from "./storage";
import { existsSync, statSync } from "node:fs";
import { Store } from "./store";
export function rangeResponse(path: string, request: Request): Response {
	if (!existsSync(path)) return new Response("Media unavailable", { status: 404 });
	const size = statSync(path).size;
	const type = /\.(mp4|m4v)$/i.test(path)
		? "video/mp4"
		: Bun.file(path).type || "application/octet-stream";
	const headers = {
		"Content-Type": type,
		"Accept-Ranges": "bytes",
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
	};
	const range = request.headers.get("range");
	if (!range) return new Response(Bun.file(path), { headers });
	const match = range.match(/^bytes=(\d*)-(\d*)$/);
	if (!match)
		return new Response(null, {
			status: 416,
			headers: { "Content-Range": `bytes */${size}` },
		});
	let start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
	let end = match[2] && match[1] ? Number(match[2]) : size - 1;
	end = Math.min(end, size - 1);
	if (
		!Number.isSafeInteger(start) ||
		!Number.isSafeInteger(end) ||
		start < 0 ||
		start >= size ||
		end < start
	)
		return new Response(null, {
			status: 416,
			headers: { "Content-Range": `bytes */${size}` },
		});
	return new Response(Bun.file(path).slice(start, end + 1), {
		status: 206,
		headers: {
			...headers,
			"Content-Range": `bytes ${start}-${end}/${size}`,
			"Content-Length": String(end - start + 1),
		},
	});
}
export function startAssetServer(
	store: Store,
	draftPath: (id: string) => string | undefined = () => undefined,
) {
	const capability = crypto.randomUUID() + crypto.randomUUID();
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			const url = new URL(request.url);
			if (
				url.searchParams.get("cap") !== capability ||
				!["GET", "HEAD"].includes(request.method)
			)
				return new Response("Not found", { status: 404 });
			const match = url.pathname.match(
				/^\/(clip|source|thumbnail|draft|style)\/([a-z0-9-]+)$/i,
			);
			if (!match) return new Response("Not found", { status: 404 });
			const [, kind, id] = match;
			const clip = kind === "clip" ? store.clip(id!) : undefined;
			const job = kind === "source" || kind === "thumbnail" ? store.job(id!) : undefined;
			const thumbJob =
				kind === "style" && id?.startsWith("thumb-") ? store.job(id.slice(6)) : undefined;
			const stylePath = thumbJob
				? `${store.root}/jobs/${thumbJob.id}/style-thumb.jpg`
				: kind === "style"
					? (
							{
								sample: `${store.root}/style-sample.mp4`,
								picture: `${store.root}/style-sample.jpg`,
								blur: `${store.root}/style-sample-blur.jpg`,
							} as Record<string, string>
						)[id!] ||
						(/^(preview|picture)-[a-z0-9-]+$/i.test(id!)
							? `${store.root}/style-previews/${id!.replace(/^(preview|picture)-/, "")}-1.${id!.startsWith("picture-") ? "jpg" : "mp4"}`
							: undefined)
					: undefined;
			const path =
				stylePath ??
				(kind === "draft" ? draftPath(id!) : undefined) ??
				clip?.file ??
				(kind === "source"
					? job?.checkpoint.source
					: job
						? `${store.root}/jobs/${job.id}/thumbnail.jpg`
						: undefined);
			if (typeof path !== "string") return new Response("Not found", { status: 404 });
			leaseMedia(store, path);
			return rangeResponse(path, request);
		},
	});
	return {
		server,
		url(kind: "clip" | "source" | "thumbnail" | "draft" | "style", id: string) {
			return `http://127.0.0.1:${server.port}/${kind}/${encodeURIComponent(id)}?cap=${capability}`;
		},
	};
}
