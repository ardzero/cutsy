import type { Store } from "./store";
export type CreatorChange = {
	creatorId: string;
	revision: string;
	checkLive: boolean;
	settingsChanged: boolean;
	deleted: boolean;
};
export class CreatorSignals {
	constructor(readonly store: Store) {}
	publish(creatorId: string, checkLive = false, deleted = false) {
		const old = this.store.get<CreatorChange | null>(
			`internal.creatorChange.${creatorId}`,
			null,
		);
		const change: CreatorChange = {
			creatorId,
			revision: crypto.randomUUID(),
			checkLive: checkLive || !!old?.checkLive,
			settingsChanged: true,
			deleted,
		};
		this.store.set(`internal.creatorChange.${creatorId}`, change);
		return change;
	}
	pending(): CreatorChange[] {
		return this.store.db
			.query<{ value: string }, []>(
				"SELECT value FROM settings WHERE key LIKE 'internal.creatorChange.%'",
			)
			.all()
			.map((row) => JSON.parse(row.value));
	}
	acknowledge(change: CreatorChange) {
		this.store.db.transaction(() => {
			const key = `internal.creatorChange.${change.creatorId}`,
				current = this.store.get<CreatorChange | null>(key, null);
			if (current?.revision === change.revision)
				this.store.db.query("DELETE FROM settings WHERE key=?").run(key);
		})();
	}
}
