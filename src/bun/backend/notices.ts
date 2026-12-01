import type { Store } from "./store";
export interface Notice {
	id: number;
	t: number;
	kind: string;
	title: string;
	body: string;
	link: string;
	read: boolean;
}
export class Notices {
	constructor(readonly store: Store) {
		store.db.exec(
			"CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY AUTOINCREMENT,t REAL,kind TEXT,title TEXT,body TEXT,link TEXT,ref TEXT UNIQUE,read_at REAL)",
		);
	}
	add(kind: string, title: string, body = "", link = "", ref?: string) {
		this.store.db.transaction(() => {
			this.store.db
				.query(
					"INSERT OR IGNORE INTO notices(t,kind,title,body,link,ref) VALUES(?,?,?,?,?,?)",
				)
				.run(
					Date.now() / 1000,
					kind.slice(0, 20),
					title.slice(0, 160),
					body.slice(0, 400),
					link.slice(0, 200),
					ref || null,
				);
			this.store.db.exec(
				"DELETE FROM notices WHERE id NOT IN (SELECT id FROM notices ORDER BY t DESC,id DESC LIMIT 100)",
			);
		})();
	}
	mine(limit = 40) {
		const items = this.store.db
			.query<Omit<Notice, "read"> & { read_at: number | null }, [number]>(
				"SELECT * FROM notices ORDER BY t DESC,id DESC LIMIT ?",
			)
			.all(Math.min(100, Math.max(1, Math.trunc(limit))))
			.map(({ read_at, ...r }) => ({ ...r, read: read_at !== null }));
		return { unread: this.unread(), items };
	}
	unread() {
		return this.store.db
			.query<{ n: number }, []>("SELECT count(*) AS n FROM notices WHERE read_at IS NULL")
			.get()!.n;
	}
	readAll() {
		this.store.db
			.query("UPDATE notices SET read_at=? WHERE read_at IS NULL")
			.run(Date.now() / 1000);
	}
}
