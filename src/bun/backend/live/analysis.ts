import { join } from "node:path";
import { writeFileSync } from "node:fs";
import type { Store } from "../store";
import type { Job, Word, Pick } from "../../../shared/model";
import { AIClient } from "../ai";
import { Speech } from "../speech";
import type { ChatSignals } from "./chat";
import { judgeTranscript, judgeSignals } from "../brain";
import { loudZscore } from "../brain/text";
import { atomicJSON, readJSON } from "../storage";
import { CREATOR_DEFAULTS, Creators } from "../creators";
import { errorText } from "../util";

const average = (values: number[]) =>
	values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const topScore = (rows: { score: number }[]) => Math.max(0, ...rows.map((r) => r.score));

export class LiveAnalysis {
	private state: {
		samples: number;
		pending: string;
		base: number;
		words: Word[];
		levels: number[];
		levelPending?: string;
		checked: number;
		lastTrigger: number;
		lastSaid?: number;
		lastSpike: number;
		spike: number | null;
		spikeWhy?: string;
		said: number | null;
	};
	private pendingBuf: Buffer;
	private levelBuf: Buffer;
	private lastSavedAt = 0;
	readonly path: string;
	constructor(
		readonly store: Store,
		readonly job: Job,
		readonly speech: Speech,
		readonly ai: AIClient,
		readonly chat: ChatSignals,
		readonly directory: string,
		readonly signal: AbortSignal,
	) {
		this.path = join(directory, "analysis.json");
		this.state = (readJSON(this.path) as typeof this.state | null) ?? {
			samples: 0,
			pending: "",
			base: 0,
			words: [],
			levels: [],
			checked: 0,
			lastTrigger: -60,
			lastSpike: -60,
			spike: null,
			said: null,
		};
		this.pendingBuf = Buffer.from(this.state.pending, "base64");
		this.levelBuf = Buffer.from(this.state.levelPending ?? "", "base64");
	}
	private persist() {
		this.state.pending = this.pendingBuf.toString("base64");
		this.state.levelPending = this.levelBuf.toString("base64");
		this.lastSavedAt = Date.now();
		atomicJSON(this.path, this.state);
	}
	private settings() {
		const persisted = this.store.job(this.job.id)?.checkpoint.liveSettings;
		if (persisted)
			return {
				...CREATOR_DEFAULTS,
				...(persisted as object),
			} as typeof CREATOR_DEFAULTS;
		const creators = new Creators(this.store);
		const creator = this.job.options.creatorId
			? creators.get(this.job.options.creatorId)
			: null;
		return {
			...CREATOR_DEFAULTS,
			...(creator ? creators.settingsFor(creator.id, creator.campaign_use) : {}),
		} as typeof CREATOR_DEFAULTS;
	}
	consume = async (pcm: Buffer, start: number) => {
		const skip = Math.max(0, this.state.samples - start) * 2;
		if (skip >= pcm.length) return;
		pcm = pcm.subarray(skip);
		this.pendingBuf = this.pendingBuf.length
			? Buffer.concat([this.pendingBuf, pcm])
			: Buffer.from(pcm);
		this.state.samples = start + skip / 2 + pcm.length / 2;
		this.levelBuf = this.levelBuf.length
			? Buffer.concat([this.levelBuf, pcm])
			: Buffer.from(pcm);
		let levelOffset = 0;
		while (levelOffset + 32000 <= this.levelBuf.length) {
			let sum = 0;
			for (let i = levelOffset; i < levelOffset + 32000; i += 2)
				sum += Math.fround(Math.fround(this.levelBuf.readInt16LE(i) / 32768) ** 2);
			this.state.levels.push(20 * Math.log10(Math.sqrt(sum / 16000 + 1e-10)));
			levelOffset += 32000;
		}
		if (levelOffset) this.levelBuf = Buffer.from(this.levelBuf.subarray(levelOffset));
		if (Date.now() - this.lastSavedAt >= 5000) this.persist();
	};
	private queue(pick: Partial<Pick> & { start: number; end: number }, reason: string) {
		const id = crypto.randomUUID();
		this.store.db.transaction(() => {
			this.store.set(`internal.livePick.${id}`, { ...pick, reason });
			this.store.db
				.query(
					"INSERT INTO live_commands(id,job_id,kind,seconds,state) VALUES(?,?,'clip',?,'queued')",
				)
				.run(id, this.job.id, pick.end - pick.start);
		})();
	}
	private verdict(
		t: number,
		transcript: number | null,
		reaction: number | null,
		result: string,
		trigger: string | null = null,
	) {
		const key = `internal.liveVerdicts.${this.job.id}`;
		const history = this.store.get<object[]>(key, []);
		history.push({ t: Math.round(t), transcript, reaction, trigger, result });
		this.store.set(key, history.slice(-6));
	}
	finish = async () => {
		while (this.pendingBuf.length >= 32000) await this.tick(true);
		this.persist();
	};
	private chatAt(second: number) {
		return this.chat.people.get(second)?.size ?? this.chat.messages.get(second) ?? 0;
	}
	private wavBytes(pcm: Buffer) {
		const header = Buffer.alloc(44);
		header.write("RIFF");
		header.writeUInt32LE(36 + pcm.length, 4);
		header.write("WAVEfmt ", 8);
		header.writeUInt32LE(16, 16);
		header.writeUInt16LE(1, 20);
		header.writeUInt16LE(1, 22);
		header.writeUInt32LE(16000, 24);
		header.writeUInt32LE(32000, 28);
		header.writeUInt16LE(2, 32);
		header.writeUInt16LE(16, 34);
		header.write("data", 36);
		header.writeUInt32LE(pcm.length, 40);
		return Buffer.concat([header, pcm]);
	}
	tick = async (hurry = false) => {
		const st = this.settings();
		const pending = this.pendingBuf;
		if (pending.length < (hurry ? 32000 : 160000)) return;
		// Quietest 50ms frame between 2.5 and 4.5 seconds avoids splitting speech.
		let cut = Math.min(144000, pending.length),
			quiet = Infinity;
		for (let at = 80000; at <= Math.min(144000, pending.length - 1600); at += 1600) {
			let sum = 0;
			for (let i = at; i < at + 1600; i += 2) sum += pending.readInt16LE(i) ** 2;
			if (sum < quiet) {
				quiet = sum;
				cut = at;
			}
		}
		const pcm = pending.subarray(0, cut),
			duration = pcm.length / 32000,
			base = this.state.base / 16000;
		const path = join(this.directory, "analysis.wav");
		writeFileSync(path, this.wavBytes(pcm));
		const words = await this.speech.transcribe(
			path,
			this.directory,
			duration,
			st.lang,
			this.signal,
			() => {},
		);
		const shifted = words.map((w) => ({ ...w, s: w.s + base, e: w.e + base }));
		this.state.words.push(...shifted);
		this.store.set(`internal.transcript.${this.job.id}`, this.state.words);
		this.state.base += cut / 2;
		this.pendingBuf = Buffer.from(pending.subarray(cut));
		const now = this.state.base / 16000;
		for (const word of shifted) {
			if (
				/\bclip\b/i.test(word.w) &&
				word.s - (this.state.lastSaid ?? -60) > 45 &&
				this.state.said === null
			) {
				this.state.said = word.s;
				this.state.lastSaid = word.s;
			}
		}
		const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
		const keys = shifted.map((w) => plain(w.w));
		for (const phrase of st.trigger_words
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean)) {
			const parts = phrase.split(/\s+/).map(plain);
			for (let i = 0; i <= keys.length - parts.length; i++)
				if (
					parts.every((p, j) => p === keys[i + j]) &&
					shifted[i]!.s - this.state.lastTrigger > 45
				) {
					const t = shifted[i]!.s;
					this.queue(
						{ start: Math.max(0, t - 30), end: t + 2 },
						`Someone said "${phrase}"`,
					);
					this.state.lastTrigger = t;
				}
		}
		const n = this.state.levels.length;
		if (n >= 60 && this.state.spike === null && n - this.state.lastSpike >= 60) {
			const values = this.state.levels
				.slice(Math.max(0, n - 190))
				.map((x) => 10 ** (x / 20));
			const pct = Math.max(0.2, Math.min(3, (st.auto_jump_pct || 60) / 100));
			const loud =
				average(values.slice(-5)) / Math.max(1e-6, average(values.slice(0, -10))) - 1;
			const counts = Array.from({ length: Math.min(n, 190) }, (_, i) =>
				this.chatAt(n - Math.min(n, 190) + i),
			);
			const chatBase = average(counts.slice(0, -10));
			const chatNow = average(counts.slice(-8));
			const why: string[] = [];
			if (loud >= pct) why.push(`loudness +${Math.round(loud * 100)}%`);
			if (chatNow >= Math.max(1.5, chatBase * (1 + pct)))
				why.push(`chat +${Math.round((chatNow / Math.max(chatBase, 0.01) - 1) * 100)}%`);
			if (why.length) {
				this.state.spikeWhy = why.join(", ");
				this.state.spike = n - 3;
				this.state.lastSpike = n;
			}
		}
		this.persist();
		if (hurry) return;
		let start = Math.max(0, now - Math.max(st.ai_every_min, 3) * 60 - 90),
			end = now;
		let trigger: string | null = null;
		if (this.state.said !== null && now >= this.state.said + 15) {
			trigger = 'Someone said "clip"';
			start = Math.max(0, this.state.said - 60);
			end = this.state.said + 15;
			this.state.said = null;
		} else if (this.state.spike !== null && now >= this.state.spike + 20) {
			trigger = this.state.spikeWhy ?? null;
			start = Math.max(0, this.state.spike - 30);
			end = this.state.spike + 20;
			this.state.spike = null;
		} else if (now - this.state.checked < (st.ai_every_min || 1) * 60) return;
		this.state.checked = now;
		this.persist();
		const skip = (result: string, transcript: number | null = null) =>
			this.verdict(end, transcript, null, result, trigger);
		const pendingPicks = this.store.db
			.query<{ id: string }, [string]>(
				"SELECT id FROM live_commands WHERE job_id=? AND kind='clip' AND state IN ('queued','running')",
			)
			.all(this.job.id)
			.map(({ id }) => this.store.get<Pick | null>(`internal.livePick.${id}`, null))
			.filter((p): p is Pick => !!p);
		const existing = [...this.store.clips(this.job.id), ...pendingPicks],
			win = this.state.words.filter((w) => w.s >= start && w.s <= end);
		if (win.length < 8) return skip("Skipped: nobody talking");
		let must =
			st.must_clip_min > 0 &&
			Date.now() -
				this.store.get(`internal.liveLastClip.${this.job.id}`, this.job.createdAt) >=
				st.must_clip_min * 60000;
		const recent = this.store
			.clips(this.job.id)
			.filter(
				(c) =>
					c.score > 0 &&
					!["failed", "cancelled", "dropped"].includes(c.state) &&
					Date.now() - this.store.get(`internal.liveMadeAt.${c.id}`, this.job.createdAt) <
						3600000,
			);
		if (recent.length >= st.live_per_hour && !must)
			return skip(`Skipped: ${st.live_per_hour} clips this hour already`);
		const options = {
			...(this.store.job(this.job.id)?.options ?? this.job.options),
			minLength: st.min_len,
			maxLength: st.max_len,
			minScore: st.min_score,
		};
		let picks: Pick[];
		try {
			picks = await judgeTranscript(
				this.ai,
				win,
				start,
				end,
				this.job.title,
				options,
				existing,
				this.signal,
				this.job.id,
				must,
				st.ai_every_min <= 2 ? 1 : 2,
			);
		} catch (error) {
			this.signal.throwIfAborted();
			const message = errorText(error);
			this.store.set(`internal.liveAnalysisError.${this.job.id}`, message.slice(-200));
			return skip("AI error: " + message.slice(-80));
		}
		const eligible = (c: Pick) =>
			c.score >= st.min_score ||
			(must &&
				c.score >= 60 &&
				win.filter((w) => w.s >= c.start && w.s <= c.end).length >= 20);
		const transcript = topScore(picks);
		if (!picks.some(eligible))
			return skip("Words judge: nothing clip-worthy", transcript);
		const lo = Math.floor(start),
			hi = Math.floor(end) + 1;
		const reactions = await judgeSignals(
			this.ai,
			loudZscore(this.state.levels).slice(lo, hi),
			this.chat.total
				? Array.from({ length: hi - lo }, (_, i) => this.chatAt(lo + i))
				: null,
			lo,
			end,
			this.signal,
			this.job.id,
		).catch((error) => {
			this.signal.throwIfAborted();
			this.store.set(
				`internal.liveAnalysisError.${this.job.id}`,
				String(error).slice(-300),
			);
			return [];
		});
		let added = 0;
		for (const pick of picks.filter(eligible)) {
			const matches = reactions.filter(
				(r) => r.score >= 50 && r.end >= pick.start - 10 && r.start <= pick.end + 10,
			);
			const reaction = topScore(matches);
			const both = matches.length > 0;
			const ok =
				both ||
				(st.decide_mode === "either" && pick.score >= 90) ||
				(must && added === 0);
			const record = (result: string) =>
				this.verdict(end, transcript, reaction, result, trigger);
			if (!ok) {
				record("Reaction judge said no, not clipped");
				continue;
			}
			if (existing.some((c) => Math.abs(c.start - pick.start) < st.min_gap_min * 60)) {
				record("Too close to the last clip");
				continue;
			}
			const why = both
				? "Both judges agreed"
				: st.decide_mode === "either" && pick.score >= 90
					? "Words judge was very sure"
					: "Forced: no clip for a while";
			this.queue(pick, `${pick.reason} (${why.toLowerCase()}.)`);
			record("Clipped: " + why.toLowerCase());
			existing.push(pick);
			must = false;
			added++;
			if (added >= (st.ai_every_min <= 2 ? 1 : 2)) break;
		}
	};
}
