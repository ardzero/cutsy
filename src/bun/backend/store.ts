import { Database } from "bun:sqlite";
import { mkdirSync, statfsSync } from "node:fs";
import { join } from "node:path";
import type { Clip, Entity, Event, Job, Options, Post, Usage } from "../../shared/model";
import { AlertOutbox } from "./alerts";
import { Notices } from "./maintenance";

const JOB_LABELS: Record<string, string> = {
	running: "started",
	succeeded: "finished",
	failed: "failed",
	cancelled: "cancelled",
};

export class Store {
	readonly db: Database;

	constructor(readonly root: string) {
		mkdirSync(root, { recursive: true });
		for (const d of ["jobs", "clips", "tools", "models", "tmp", "fonts"])
			mkdirSync(join(root, d), { recursive: true });
		this.db = new Database(join(root, "cutsy.sqlite"));
		this.db
			.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-16000; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,state TEXT NOT NULL,created INTEGER NOT NULL,data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS clips(id TEXT PRIMARY KEY,job_id TEXT NOT NULL REFERENCES jobs(id),data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS entities(id TEXT PRIMARY KEY,kind TEXT NOT NULL,data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT,time INTEGER,title TEXT,detail TEXT,read INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY AUTOINCREMENT,time INTEGER,provider TEXT,model TEXT,purpose TEXT,input INTEGER,output INTEGER,jobId TEXT);
  CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,at INTEGER,state TEXT,data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS leases(key TEXT PRIMARY KEY,owner TEXT,expires INTEGER);
  CREATE TABLE IF NOT EXISTS live_commands(id TEXT PRIMARY KEY,job_id TEXT NOT NULL REFERENCES jobs(id),kind TEXT NOT NULL,seconds REAL,state TEXT NOT NULL DEFAULT 'queued',error TEXT);
  CREATE INDEX IF NOT EXISTS idx_clips_job ON clips(job_id);
  CREATE INDEX IF NOT EXISTS idx_jobs_state ON jobs(state);
  CREATE INDEX IF NOT EXISTS idx_entities_kind ON entities(kind);
  PRAGMA user_version=2;`);
	}

	get<T>(key: string, fallback: T): T {
		const r = this.db
			.query<{ value: string }, [string]>("SELECT value FROM settings WHERE key=?")
			.get(key);
		return r ? (JSON.parse(r.value) as T) : fallback;
	}

	set(key: string, value: unknown) {
		this.db
			.query(
				"INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
			)
			.run(key, JSON.stringify(value));
	}

	settings(): Record<string, unknown> {
		return Object.fromEntries(
			this.db
				.query<{ key: string; value: string }, []>("SELECT * FROM settings")
				.all()
				.filter((r) => !r.key.startsWith("internal."))
				.map((r) => [r.key, JSON.parse(r.value)]),
		);
	}

	jobs = (): Job[] =>
		this.db
			.query<{ data: string }, []>("SELECT data FROM jobs ORDER BY created DESC")
			.all()
			.map((r) => JSON.parse(r.data) as Job);

	job = (id: string): Job | undefined => {
		const r = this.db
			.query<{ data: string }, [string]>("SELECT data FROM jobs WHERE id=?")
			.get(id);
		return r ? (JSON.parse(r.data) as Job) : undefined;
	};

	queueEpoch = () => this.get<number>("internal.queueEpoch", 0);
	bumpQueue = () => this.set("internal.queueEpoch", this.queueEpoch() + 1);

	saveJob(j: Job) {
		const before = this.job(j.id);
		if (!before || before.state !== j.state) this.bumpQueue();
		j.updatedAt = Date.now();
		this.db
			.query(
				"INSERT INTO jobs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,data=excluded.data",
			)
			.run(j.id, j.state, j.createdAt, JSON.stringify(j));
		if (before && before.state !== j.state && JOB_LABELS[j.state]) {
			const kind = j.kind === "live" ? "Recording" : "Video";
			this.event(
				`${kind} ${JOB_LABELS[j.state]}`,
				j.title + (j.error ? `: ${j.error}` : ""),
				`job:${j.id}:${j.state}`,
			);
		}
	}

	patchJob(id: string, patch: Partial<Job>) {
		const j = this.job(id);
		if (j) this.saveJob({ ...j, ...patch });
	}

	createJob(source: string, kind: Job["kind"], options: Options, title: string): Job {
		const j: Job = {
			id: crypto.randomUUID(),
			title,
			source,
			kind,
			options,
			state: "queued",
			stage: "Waiting",
			progress: 0,
			checkpoint: { campaignKey: options.campaignId ?? "" },
			error: null,
			createdAt: Date.now(),
			updatedAt: Date.now(),
		};
		this.saveJob(j);
		return j;
	}

	claim(lane?: "quick" | "heavy"): Job | undefined {
		return this.db.transaction(() => {
			if (
				this.get("internal.updateApplying", false) ||
				this.get("internal.storageMigrating", false)
			)
				return;
			const filter =
				lane === "quick"
					? "AND json_extract(data,'$.kind')='render'"
					: lane === "heavy"
						? "AND json_extract(data,'$.kind')!='render'"
						: "";
			const r = this.db
				.query<{ data: string }, []>(
					`SELECT data FROM jobs WHERE state='queued' ${filter} ORDER BY CASE WHEN json_extract(data,'$.kind')='render' THEN 0 ELSE 1 END, created LIMIT 1`,
				)
				.get();
			if (!r) return;
			const j = JSON.parse(r.data) as Job;
			j.state = "running";
			this.saveJob(j);
			return j;
		})();
	}

	acquireClip(id: string, owner: string, expires: number) {
		return this.db.transaction(() => {
			this.db
				.query("DELETE FROM leases WHERE key=? AND expires<?")
				.run(`clip:${id}`, Date.now());
			return (
				this.db
					.query("INSERT OR IGNORE INTO leases VALUES(?,?,?)")
					.run(`clip:${id}`, owner, expires).changes === 1
			);
		})();
	}

	releaseClip = (id: string, owner: string) =>
		this.db.query("DELETE FROM leases WHERE key=? AND owner=?").run(`clip:${id}`, owner);

	clipInUse = (id: string) =>
		!!this.db
			.query("SELECT key FROM leases WHERE key=? AND expires>?")
			.get(`clip:${id}`, Date.now());

	hasActiveWork = (includeQueued = true) =>
		!!this.db
			.query(
				includeQueued
					? "SELECT 1 FROM jobs WHERE state IN ('running','queued') LIMIT 1"
					: "SELECT 1 FROM jobs WHERE state='running' LIMIT 1",
			)
			.get() ||
		!!this.db.query("SELECT 1 FROM leases WHERE expires>? LIMIT 1").get(Date.now());

	clips = (jobId?: string): Clip[] =>
		(jobId
			? this.db
					.query<{ data: string }, [string]>("SELECT data FROM clips WHERE job_id=?")
					.all(jobId)
			: this.db.query<{ data: string }, []>("SELECT data FROM clips").all()
		).map((r) => JSON.parse(r.data) as Clip);

	clip = (id: string): Clip | undefined => {
		const r = this.db
			.query<{ data: string }, [string]>("SELECT data FROM clips WHERE id=?")
			.get(id);
		return r ? (JSON.parse(r.data) as Clip) : undefined;
	};

	savePipelineClip(clip: Clip) {
		this.db
			.transaction(() => {
				const cur = this.clip(clip.id);
				if (!cur || cur.revision !== clip.revision) return;
				clip.title = cur.title;
				clip.description = cur.description;
				clip.hashtags = cur.hashtags;
				clip.draft = cur.draft;
				clip.style = cur.style;
				this.saveClip(clip);
			})
			.immediate();
	}

	saveClip(c: Clip, revive = false) {
		const cur = this.clip(c.id);
		const cancelled = this.job(c.jobId)?.state === "cancelled";
		if ((cancelled || (!revive && cur?.state === "dropped")) && c.state !== "dropped")
			c = { ...c, state: "dropped", error: null };
		this.db
			.query(
				"INSERT INTO clips VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
			)
			.run(c.id, c.jobId, JSON.stringify(c));
	}

	entities = (kind: string): Entity[] =>
		this.db
			.query<{ data: string }, [string]>("SELECT data FROM entities WHERE kind=?")
			.all(kind)
			.map((r) => JSON.parse(r.data) as Entity);

	entity = (id: string): Entity | undefined => {
		const r = this.db
			.query<{ data: string }, [string]>("SELECT data FROM entities WHERE id=?")
			.get(id);
		return r ? (JSON.parse(r.data) as Entity) : undefined;
	};

	saveEntity(e: Entity) {
		this.db
			.query(
				"INSERT INTO entities VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
			)
			.run(e.id, e.kind, JSON.stringify(e));
	}

	event(title: string, detail = "", ref?: string) {
		try {
			new Notices(this).add("activity", title, detail, "", ref);
			new AlertOutbox(this).enqueue(title, detail, ref);
			this.db
				.query("INSERT INTO events(time,title,detail) VALUES(?,?,?)")
				.run(Date.now(), title, detail);
		} catch {}
	}

	events = (): Event[] =>
		this.db
			.query<Event, []>("SELECT * FROM events ORDER BY id DESC LIMIT 100")
			.all()
			.map((e) => ({ ...e, read: Boolean(e.read) }));

	usage(
		input: number,
		output: number,
		provider: string,
		model: string,
		purpose: string,
		jobId: string | null,
	) {
		this.db
			.query(
				"INSERT INTO usage(time,provider,model,purpose,input,output,jobId) VALUES(?,?,?,?,?,?,?)",
			)
			.run(
				Date.now(),
				provider,
				model,
				purpose,
				Math.max(0, Math.trunc(input)),
				Math.max(0, Math.trunc(output)),
				jobId,
			);
	}

	usages = (): Usage[] =>
		this.db.query<Usage, []>("SELECT * FROM usage ORDER BY id DESC LIMIT 2000").all();

	posts = (): Post[] =>
		this.db
			.query<{ data: string }, []>("SELECT data FROM posts ORDER BY at")
			.all()
			.map((r) => JSON.parse(r.data) as Post);

	savePost(p: Post) {
		this.db
			.query(
				"INSERT INTO posts VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET at=excluded.at,state=excluded.state,data=excluded.data",
			)
			.run(p.id, p.at, p.state, JSON.stringify(p));
	}

	storage() {
		const s = statfsSync(this.root);
		return { path: this.root, free: s.bavail * s.bsize, total: s.blocks * s.bsize };
	}

	recover() {
		this.db.exec("DELETE FROM leases");
		for (const j of this.jobs()) {
			if (j.state === "cancelled" && j.stage === "Stopping")
				this.patchJob(j.id, { stage: "Cancelled" });
			else if (j.state === "running")
				this.patchJob(j.id, { state: "queued", stage: "Recovering after restart" });
		}
		for (const p of this.posts())
			if (p.state === "uploading")
				this.savePost({
					...p,
					state: "blocked",
					error:
						"Upload interrupted. Check the platform before retrying to avoid a duplicate.",
				});
	}

	close = () => this.db.close();
}
