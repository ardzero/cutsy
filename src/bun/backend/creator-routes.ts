import { Creators } from "./creators";
import { Profiles } from "./profiles";
import { Campaigns } from "./campaigns";
import { channelLink } from "./profiles";
import { CreatorSignals } from "./creator-signals";
import {
	creatorRequestSchema,
	type CreatorRecord,
	type CreatorResult,
} from "../../shared/creators";
import type { Store } from "./store";
export class CreatorRoutes {
	readonly changes: CreatorSignals;
	constructor(
		readonly store: Store,
		readonly creators: Creators,
		readonly profiles: Profiles,
		readonly campaigns: Campaigns,
		readonly deleteJob: (id: string) => Promise<void>,
	) {
		this.changes = new CreatorSignals(store);
	}
	private refresh(id: string) {
		void this.profiles.refresh(this.store, id, true).catch(() => {});
	}
	private changed(id: string, check = false) {
		this.changes.publish(id, check);
	}
	private active(id: string) {
		return this.store
			.jobs()
			.find(
				(j) =>
					j.kind === "live" &&
					j.options.creatorId === id &&
					["queued", "running"].includes(j.state),
			);
	}
	rows() {
		return this.creators.all().map((c) => {
			if (this.profiles.needsRefresh(c)) this.refresh(c.id);
			return {
				...c,
				live_job: this.active(c.id)?.id || null,
				log: this.creators.readLog(c.id, 30),
			};
		});
	}
	usage() {
		const output: Record<
			string,
			{
				streamers: { id: string; name: string; use: boolean }[];
				videos: number;
				clips: number;
				posted: number;
				planned: number;
			}
		> = {};
		for (const c of this.creators.library())
			output[c.key] = { streamers: [], videos: 0, clips: 0, posted: 0, planned: 0 };
		for (const creator of this.creators.all())
			for (const key of creator.campaign_keys)
				output[key]?.streamers.push({
					id: creator.id,
					name: creator.name,
					use: creator.campaign_use === key,
				});
		const posts = this.store.posts();
		for (const job of this.store.jobs()) {
			const key = String(job.checkpoint.campaign || job.checkpoint.campaignKey || ""),
				row = output[key];
			if (!row || job.kind === "render") continue;
			row.videos++;
			for (const clip of this.store.clips(job.id)) {
				if (clip.state !== "succeeded") continue;
				row.clips++;
				const states = posts.filter((p) => p.clipId === clip.id).map((p) => p.state);
				if (states.includes("posted")) row.posted++;
				if (
					states.some((s) =>
						["queued", "scheduled", "posting", "uploading", "processing"].includes(s),
					)
				)
					row.planned++;
			}
		}
		return output;
	}
	async follow(
		name: string,
		channels: Record<string, string>,
		record = true,
		liveOn = "",
	) {
		name = name.replace(/\s+/g, " ").trim().slice(0, 60);
		if (!name) throw Error("Pick a streamer first.");
		const normalized = Object.fromEntries(
			Object.entries(channels)
				.filter(([p, u]) => ["youtube", "twitch", "kick"].includes(p) && u.trim())
				.map(([p, u]) => [p, channelLink(u)]),
		);
		if (!Object.keys(normalized).length) throw Error("Pick a streamer first.");
		const wanted = new Set(
			Object.values(normalized).map((u) => u.toLowerCase().replace(/\/$/, "")),
		);
		const existing = this.creators
			.all()
			.find((c) =>
				Object.values(c.channels).some((u) =>
					wanted.has(u.toLowerCase().replace(/\/$/, "")),
				),
			);
		const creator = existing
			? this.creators.update(existing.id, {
					channels: { ...normalized, ...existing.channels },
					...(record ? { auto_watch: true } : {}),
				})
			: this.creators.create({
					name,
					channels: normalized,
					channel: normalized[liveOn] || Object.values(normalized)[0],
					auto_watch: record,
				});
		if (!existing)
			this.creators.log(
				creator.id,
				record
					? "Added from Live now: clipping whenever they go live"
					: "Added from the suggestions",
			);
		this.refresh(creator.id);
		this.changed(creator.id, record);
		const active = this.active(creator.id),
			others = this.creators
				.all()
				.filter((c) => c.id !== creator.id && this.active(c.id));
		const limit = this.store.get("liveLimit", 0);
		return {
			creator,
			existed: !!existing,
			recording: !!active,
			waiting_for:
				record && !active && limit > 0 && others.length >= limit ? others[0]!.name : "",
		};
	}
	async remove(id: string, keepVideos = false) {
		if (!this.creators.get(id)) throw Error("Creator not found");
		const jobs = this.store.jobs().filter((j) => j.options.creatorId === id);
		if (
			jobs.some((j) => ["queued", "running"].includes(j.state) || j.stage === "Stopping")
		)
			throw Error("This creator has active work. Stop it before removing the creator.");
		const clipIds = new Set(jobs.flatMap((j) => this.store.clips(j.id).map((c) => c.id)));
		if (
			!keepVideos &&
			this.store.posts().some((p) => p.state !== "cancelled" && clipIds.has(p.clipId))
		)
			throw Error("Keep the videos to preserve posting history.");
		for (const job of jobs) {
			if (keepVideos) {
				job.options.creatorId = null;
				this.store.saveJob(job);
			} else await this.deleteJob(job.id);
		}
		this.store.db.transaction(() => {
			this.store.db.query("DELETE FROM entities WHERE id=? AND kind='creator'").run(id);
			this.store.db
				.query("DELETE FROM settings WHERE key=?")
				.run(`internal.creator.log.${id}`);
		})();
		this.changes.publish(id, false, true);
		return { ok: true, videos: jobs.length, kept: keepVideos };
	}
	async handle(raw: unknown): Promise<CreatorResult> {
		const input = creatorRequestSchema.parse(raw);
		if (input.action === "follow")
			return this.follow(input.name, input.channels, input.record, input.liveOn);
		if (input.action === "delete") return this.remove(input.id, input.keepVideos);
		if (input.action === "list") return this.rows();
		if (input.action === "library")
			return { campaigns: this.creators.library(), usage: this.usage() };
		if (input.action === "brandLogo") {
			const e = this.creators.campaign(input.key);
			if (!e?.id)
				throw Error("This campaign has no brand picture. Upload a logo instead.");
			const picture = await this.campaigns.brandLogo(String(e.id));
			if (!picture)
				throw Error("This campaign has no brand picture. Upload a logo instead.");
			const result = await this.creators.uploadLogo(input.key, picture.data);
			for (const creator of this.creators.all())
				if (creator.campaign_keys.includes(input.key)) this.changed(creator.id);
			return result;
		}
		if (input.action === "addCampaign") {
			const entry = input.data.id
				? await this.campaigns.forCreator(String(input.data.id))
				: Object.fromEntries(
						["name", "url", "rate", "brief"].map((k) => [k, input.data[k]]),
					);
			const result = this.creators.addCampaign(entry, input.id);
			if (input.id) {
				this.creators.log(input.id, `Campaign added: ${result.campaign.name}`);
				this.changed(input.id);
			}
			return { ...result, tags: result.added, campaigns: this.creators.library() };
		}
		const affectedCreators =
			input.action === "dropCampaign"
				? this.creators
						.all()
						.filter((creator) => creator.campaign_keys.includes(input.key))
				: [];
		const result = await this.creators.handle(input);
		if (input.action === "create" || input.action === "update") {
			const creator = result as CreatorRecord;
			if (input.action === "create" || input.data.channels || input.data.channel)
				this.refresh(creator.id);
			this.changed(creator.id, !!input.data.auto_watch);
		}
		if (
			input.action === "editCampaign" ||
			input.action === "dropCampaign" ||
			input.action === "logo"
		)
			for (const c of input.action === "dropCampaign"
				? affectedCreators
				: this.creators.all())
				if (
					input.action === "dropCampaign" ||
					c.campaign_keys.includes(input.key) ||
					("id" in input && input.id === c.id)
				) {
					this.changed(c.id);
					if (input.action !== "logo")
						this.creators.log(
							c.id,
							`Campaign ${input.action === "editCampaign" ? "changed" : "removed"}`,
						);
				}
		return result;
	}
}
