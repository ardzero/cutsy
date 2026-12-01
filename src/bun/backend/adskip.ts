export type Segment = {
	uri: string;
	dur: number;
	title: string;
	pdt: number | null;
	init: string;
	lines: string[];
	ad: boolean;
};
export const isTwitch = (value: string): boolean => {
	try {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			!url.username &&
			!url.password &&
			!url.port &&
			[".ttvnw.net", ".live-video.net", ".twitch.tv"].some((host) =>
				url.hostname.endsWith(host),
			) &&
			value.includes(".m3u8")
		);
	} catch {
		return false;
	}
};
export const attrs = (line: string): Record<string, string> =>
	Object.fromEntries(
		[...line.slice(line.indexOf(":") + 1).matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)].map(
			(m) => [m[1]!, m[2]!.replace(/^"|"$/g, "")],
		),
	);
const when = (value?: string): number | null => {
	const time = Date.parse(value ?? "");
	return Number.isFinite(time) ? time / 1000 : null;
};
const numeric = (value: string | undefined, fallback: number): number => {
	const n = Number(value);
	return value?.trim() && Number.isFinite(n) ? n : fallback;
};
export const parse = (
	text: string,
	base = "",
): { target: number; ended: boolean; segments: Segment[] } => {
	const ads: [number, number][] = [],
		segments: Segment[] = [];
	let lines: string[] = [],
		target = 2,
		ended = false,
		init = "";
	const resolve = (value: string) => (base ? new URL(value, base).href : value);
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line) continue;
		if (line.startsWith("#EXT-X-DATERANGE")) {
			const a = attrs(line),
				start = when(a["START-DATE"]);
			if (
				(a.CLASS === "twitch-stitched-ad" || a.ID?.startsWith("stitched-ad")) &&
				start !== null
			)
				ads.push([
					start,
					start + Math.max(numeric(a.DURATION || a["PLANNED-DURATION"], 0), 0.5),
				]);
		} else if (line.startsWith("#EXT-X-TARGETDURATION:"))
			target = Math.trunc(numeric(line.split(":")[1], target));
		else if (line.startsWith("#EXT-X-ENDLIST")) ended = true;
		else if (line.startsWith("#EXT-X-MAP")) {
			const a = attrs(line);
			init = a.URI ? `#EXT-X-MAP:URI="${resolve(a.URI)}"` : "";
		} else if (
			["#EXTINF", "#EXT-X-PROGRAM-DATE-TIME", "#EXT-X-DISCONTINUITY"].some((prefix) =>
				line.startsWith(prefix),
			)
		)
			lines.push(line);
		else if (!line.startsWith("#")) {
			const info = lines.find((x) => x.startsWith("#EXTINF")) ?? "#EXTINF:2.0,";
			segments.push({
				uri: resolve(line),
				dur: numeric(info.split(":")[1]?.split(",")[0], 2),
				title: info.includes(",") ? info.slice(info.indexOf(",") + 1) : "",
				pdt: when(lines.find((x) => x.startsWith("#EXT-X-PROGRAM-DATE-TIME"))?.slice(25)),
				init,
				lines: lines.filter((x) => !x.startsWith("#EXT-X-DISCONTINUITY")),
				ad: false,
			});
			lines = [];
		}
	}
	for (const segment of segments)
		segment.ad =
			segment.title.toLowerCase().includes("amazon") ||
			(segment.pdt !== null &&
				ads.some(([a, b]) => a <= segment.pdt! && segment.pdt! < b));
	return { target, ended, segments };
};
export class AdPlaylist {
	next = 0;
	gap = false;
	skipped = 0;
	seen = new Set<string>();
	kept: [number, Segment, boolean][] = [];
	relay(upstream: string, text: string): string {
		const { target, ended, segments } = parse(text, upstream);
		for (const segment of segments) {
			if (this.seen.has(segment.uri)) continue;
			this.seen.add(segment.uri);
			if (this.seen.size > 400) this.seen.delete(this.seen.values().next().value!);
			if (segment.ad) {
				this.gap = true;
				this.skipped += segment.dur;
				continue;
			}
			this.kept.push([this.next++, segment, this.gap]);
			if (this.kept.length > 24) this.kept.shift();
			this.gap = false;
		}
		const out = [
			"#EXTM3U",
			"#EXT-X-VERSION:6",
			`#EXT-X-TARGETDURATION:${Math.max(target, 1)}`,
			`#EXT-X-MEDIA-SEQUENCE:${this.kept[0]?.[0] ?? 0}`,
		];
		let shown: string | null = null;
		for (const [, segment, gap] of this.kept) {
			if (gap) out.push("#EXT-X-DISCONTINUITY");
			if (segment.init && (gap || segment.init !== shown)) {
				out.push(segment.init);
				shown = segment.init;
			}
			out.push(...segment.lines, segment.uri);
		}
		if (ended) out.push("#EXT-X-ENDLIST");
		return out.join("\n") + "\n";
	}
}

// Each download owns its server and closes it in finally. No reusable public proxy.
export const startAdRelay = (
	upstream: string,
	signal?: AbortSignal,
	fetcher: typeof fetch = fetch,
) => {
	if (!isTwitch(upstream)) throw new Error("Unsupported stream playlist");
	const token = crypto.randomUUID();
	const playlist = new AdPlaylist();
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		idleTimeout: 255,
		fetch: async (request) => {
			const url = new URL(request.url);
			if (request.method !== "GET" || url.pathname !== `/${token}/hls.m3u8`)
				return new Response(null, { status: 404 });
			const deadline = Date.now() + 150000;
			try {
				while (true) {
					const response = await fetcher(upstream, {
						redirect: "error",
						signal: signal
							? AbortSignal.any([signal, AbortSignal.timeout(10000)])
							: AbortSignal.timeout(10000),
						headers: { "User-Agent": "Mozilla/5.0" },
					});
					if (!response.ok) throw new Error("Playlist unavailable");
					const body = playlist.relay(upstream, await response.text());
					if (
						body.includes("#EXTINF") ||
						body.includes("#EXT-X-ENDLIST") ||
						Date.now() > deadline
					)
						return new Response(body, {
							headers: {
								"Content-Type": "application/vnd.apple.mpegurl",
								"Cache-Control": "no-store",
							},
						});
					await Bun.sleep(1000);
					signal?.throwIfAborted();
				}
			} catch {
				return new Response(null, { status: 502 });
			}
		},
	});
	return {
		url: `http://127.0.0.1:${server.port}/${token}/hls.m3u8`,
		playlist,
		stop: () => server.stop(true),
	};
};
