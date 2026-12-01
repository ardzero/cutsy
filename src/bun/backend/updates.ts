import type { NativeUpdates } from "./native-updates";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Store } from "./store";
export const currentVersion = (root: string): string => {
	try {
		let g = join(root, ".git");
		if (!existsSync(join(g, "HEAD")))
			g = resolve(root, readFileSync(g, "utf8").split(":").slice(1).join(":").trim());
		const head = readFileSync(join(g, "HEAD"), "utf8").trim();
		const valid = (s: string) => (/^[0-9a-f]{40}$/.test(s) ? s : "");
		if (!head.startsWith("ref:")) return valid(head);
		const ref = head.slice(4).trim();
		const places = [g];
		if (existsSync(join(g, "commondir")))
			places.push(resolve(g, readFileSync(join(g, "commondir"), "utf8").trim()));
		for (const dir of places) {
			try {
				const sha = valid(readFileSync(join(dir, ref), "utf8").trim());
				if (sha) return sha;
			} catch {}
			try {
				for (const line of readFileSync(join(dir, "packed-refs"), "utf8").split("\n")) {
					const [sha, name] = line.split(" ");
					if (name === ref) return valid(sha!);
				}
			} catch {}
		}
	} catch {}
	return "";
};
export interface UpdateNote {
	sha: string;
	title: string;
	date: string;
}
export interface UpdateResult {
	current: string;
	latest: string;
	behind: number | null;
	notes: UpdateNote[];
	url: string;
	restart: boolean;
}
export class Updates {
	native?: NativeUpdates;
	private checked = 0;
	private result: UpdateResult | null = null;
	private pending: Promise<UpdateResult | null> | null = null;
	constructor(
		readonly store: Store,
		readonly running: string,
		readonly onDisk: () => string,
		readonly fetcher: typeof fetch = fetch,
		readonly repo = "ardzero/cutsy",
		readonly branch = "main",
		readonly enabled = true,
	) {}
	latest() {
		return this.enabled ? this.result : null;
	}
	check(force = false): Promise<UpdateResult | null> {
		if (!this.enabled || !this.running || !/^[\w.-]+\/[\w.-]+$/.test(this.repo))
			return Promise.resolve(null);
		if (this.pending) return this.pending;
		if (!force && Date.now() - this.checked < 60000) return Promise.resolve(this.result);
		this.checked = Date.now();
		this.pending = this.fetchLatest().finally(() => {
			this.pending = null;
		});
		return this.pending;
	}
	private async fetchLatest() {
		try {
			const r = await this.fetcher(
				"https://github.com/" + this.repo + ".git/info/refs?service=git-upload-pack",
				{ signal: AbortSignal.timeout(15000), redirect: "error" },
			);
			if (!r.ok) return this.result;
			const text = await r.text(),
				escaped = this.branch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const top = text.match(
				new RegExp("([0-9a-f]{40}) refs/heads/" + escaped + "[\\x00\\n]"),
			)?.[1];
			if (!top || top === this.running) {
				this.result = null;
				return null;
			}
			if (this.result?.latest === top.slice(0, 7) && this.result.behind !== null)
				return this.result;
			let behind: number | null = null,
				notes: UpdateNote[] = [];
			try {
				const c = await this.fetcher(
					"https://api.github.com/repos/" +
						this.repo +
						"/compare/" +
						this.running +
						"..." +
						encodeURIComponent(this.branch),
					{
						headers: { Accept: "application/vnd.github+json" },
						signal: AbortSignal.timeout(20000),
						redirect: "error",
					},
				);
				if (c.ok) {
					const d = (await c.json()) as {
						ahead_by?: number;
						commits?: {
							sha?: string;
							commit?: { message?: string; committer?: { date?: string } };
						}[];
					};
					behind = Number(d.ahead_by ?? 0);
					notes = (d.commits ?? [])
						.slice()
						.reverse()
						.slice(0, 20)
						.map((c) => ({
							sha: (c.sha ?? "").slice(0, 7),
							title: (c.commit?.message ?? "").trim().split("\n")[0]!.slice(0, 140),
							date: (c.commit?.committer?.date ?? "").slice(0, 10),
						}));
				}
			} catch {}
			this.result =
				behind === 0
					? null
					: {
							current: this.running.slice(0, 7),
							latest: top.slice(0, 7),
							behind,
							notes,
							url:
								"https://github.com/" +
								this.repo +
								"/commits/" +
								encodeURIComponent(this.branch),
							restart: this.onDisk() === top,
						};
		} catch {}
		return this.result;
	}
	noteVersion(usedBefore: boolean, now = Date.now()) {
		if (!this.running) return;
		const had = this.store.get("internal.version", { version: "", updated: 0 });
		if (had.version !== this.running)
			this.store.set("internal.version", {
				version: this.running,
				updated: had.version || usedBefore ? now : 0,
			});
	}
	updated(now = Date.now()) {
		const had = this.store.get("internal.version", { version: "", updated: 0 });
		return had.updated && now - had.updated < 7 * 86400000
			? { version: had.version.slice(0, 7), at: had.updated / 1000 }
			: null;
	}
	state() {
		if (this.native) return this.native.state();
		return {
			can: false,
			why: "Install signed Cutsy releases manually. Source checkout replacement is unavailable in the native app.",
			auto: false,
			doing: "",
			error: "",
			percent: 0,
			version: this.running.slice(0, 7),
		};
	}
}
