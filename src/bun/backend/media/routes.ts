import { isYoutube } from "./captions";
const botCheck = /not a bot|confirm you.?re not|sign in to confirm(?! your age)/i;
const dataRefused = /HTTP Error 403|403: Forbidden|ffmpeg exited with code 8/i;
const proxyDown =
	/Unable to connect to proxy|ProxyError|Tunnel connection failed|Connection refused/i;
const blocked =
	"YouTube is refusing downloads right now. Import the video file or try a Twitch or Kick link. YouTube links will be tried again in a few minutes.";
export class YoutubeRoutes {
	private refused = new Map<string, number>();
	private pausedUntil = 0;
	private last = "";
	constructor(
		readonly proxies: string[] = [],
		readonly now = Date.now,
		readonly wait = (signal?: AbortSignal) =>
			new Promise<void>((resolve, reject) => {
				const done = () => {
					signal?.removeEventListener("abort", abort);
					resolve();
				};
				const timer = setTimeout(done, 3000);
				const abort = () => {
					clearTimeout(timer);
					reject(signal?.reason);
				};
				signal?.addEventListener("abort", abort, { once: true });
				if (signal?.aborted) abort();
			}),
	) {}
	reset() {
		this.refused.clear();
		this.pausedUntil = 0;
	}
	paused() {
		return this.now() < this.pausedUntil;
	}
	noteRefusal(url: string, error: unknown) {
		return (
			isYoutube(url) && (botCheck.test(String(error)) || dataRefused.test(String(error)))
		);
	}
	async run<T>(
		url: string,
		work: (args: string[]) => Promise<T>,
		signal?: AbortSignal,
	): Promise<T> {
		if (!isYoutube(url)) return work([]);
		if (this.paused()) throw new Error(blocked);
		const apps = ["--extractor-args", "youtube:player_client=web_safari,mweb,android_vr"];
		const routes = [
			{ name: "direct", args: [] as string[] },
			{ name: "apps", args: apps },
		];
		for (const [index, proxy] of this.proxies.entries()) {
			routes.push(
				{ name: `via${index}`, args: ["--proxy", proxy] },
				{ name: `via${index}-apps`, args: ["--proxy", proxy, ...apps] },
			);
		}
		routes.sort((a, b) => Number(b.name === this.last) - Number(a.name === this.last));
		let tried = 0;
		for (const route of routes) {
			signal?.throwIfAborted();
			if ((this.refused.get(route.name) ?? 0) > this.now()) continue;
			tried++;
			try {
				let value: T;
				try {
					value = await work(route.args);
				} catch (error) {
					signal?.throwIfAborted();
					if (!dataRefused.test(String(error)) || botCheck.test(String(error)))
						throw error;
					await this.wait(signal);
					value = await work(route.args);
				}
				this.last = route.name;
				return value;
			} catch (error) {
				signal?.throwIfAborted();
				if (
					!this.noteRefusal(url, error) &&
					!(route.name.startsWith("via") && proxyDown.test(String(error)))
				)
					throw error;
				this.refused.set(route.name, this.now() + 600000);
			}
		}
		this.pausedUntil = this.now() + (tried ? 600000 : 60000);
		throw new Error(blocked);
	}
}
export const youtubeRoutes = new YoutubeRoutes(
	(process.env.CUTSY_YT_PROXIES || "")
		.split(",")
		.map((value) => value.trim())
		.filter(Boolean),
);
