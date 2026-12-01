/** Counts reaction activity without retaining chat content. All times use the recording clock. */
export class ChatSignals {
	readonly messages = new Map<number, number>();
	readonly people = new Map<number, Set<string>>();
	total = 0;
	private kept = 0;
	private seen = new Set<string>();
	private backlog = true;
	add(second: number, author?: string, count = 1) {
		if (!Number.isFinite(second) || second < 0 || !Number.isInteger(count) || count < 1)
			return;
		second = Math.floor(second);
		this.messages.set(second, (this.messages.get(second) ?? 0) + count);
		this.total += count;
		if (author) {
			const names = this.people.get(second) ?? new Set<string>();
			names.add(author.slice(0, 128).toLowerCase());
			this.people.set(second, names);
		}
		if (second - this.kept < 60) return;
		for (const time of this.people.keys())
			if (time < second - 600) this.people.delete(time);
		for (const time of this.messages.keys())
			if (time < second - 600) this.messages.delete(time);
		this.kept = second;
	}
	twitch(line: string, second: number): string | null {
		if (line.length > 8192) return null;
		if (line.startsWith("PING")) return "PONG :tmi.twitch.tv\r\n";
		if (!line.includes(" PRIVMSG #")) return null;
		const author = /^:([A-Za-z0-9_]{2,25})!/.exec(line)?.[1];
		this.add(second, author);
		return null;
	}
	/** The initial recent-message page is backlog, including after reconnect. */
	recent(rows: readonly { id: string; author?: string }[], second: number) {
		for (const row of rows.slice(-400)) {
			if (!row.id || this.seen.has(row.id)) continue;
			if (!this.backlog) this.add(second, row.author);
			this.seen.add(row.id);
		}
		while (this.seen.size > 400) this.seen.delete(this.seen.values().next().value!);
		this.backlog = false;
	}
	reconnect() {
		this.backlog = true;
	}
	spike(start: number, end: number, elapsed: number) {
		if (!this.total || elapsed < 60) return false;
		const a = Math.trunc(start),
			b = Math.trunc(end) + 6;
		let messages = 0,
			people = 0;
		for (let second = a; second <= b; second++) {
			messages += this.messages.get(second) ?? 0;
			people += this.people.get(second)?.size ?? 0;
		}
		if (messages / (b - a + 1) <= Math.max((3 * this.total) / elapsed, 1)) return false;
		if (!this.people.size) return true;
		const average =
			[...this.people.values()].reduce((sum, names) => sum + names.size, 0) /
			this.people.size;
		return people / (b - a + 1) >= Math.max(2, 1.5 * average);
	}
}
