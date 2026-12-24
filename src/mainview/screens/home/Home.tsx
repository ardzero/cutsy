import type { Snapshot } from "../../../shared/model";
import { navigate, setShell, useSnapshot } from "../../lib/store";
import {
	Button,
	Card,
	Empty,
	Icon,
	Page,
	Pill,
	SectionHead,
	LiveDot,
	type IconName,
} from "../../ui/kit";
import { BarChart, type Bar } from "../../ui/BarChart";
import { Composer } from "../composer/Composer";
import {
	FAMOUS_GRID,
	FamousGridSkeleton,
	LiveStageSkeleton,
	DiscoveryNote,
	FamousCard,
	LiveStage,
	trendingRows,
	useFamous,
	useLiveStreams,
} from "../discover/parts";
import {
	CampaignCard,
	CampaignGridSkeleton,
	useCampaignListing,
} from "../campaigns/parts";
import { CreatorAvatar } from "../../app/CreatorAvatar";
import {
	liveOn,
	useCreators,
	useUsage,
	formatCount,
	type CreatorRow,
} from "../../app/data";
import { dayKey } from "../../app/format";

const DAY = 86_400_000;

const HomeLive = () => {
	const famous = useFamous();
	const live = useLiveStreams();
	const ready = famous.data !== undefined || live.data !== undefined;
	const failed = !ready && Boolean(famous.error) && Boolean(live.error);
	const trending = trendingRows(famous.data ?? [], live.data ?? []);
	const offline = (famous.data ?? []).filter((row) => !row.live).slice(0, 10);
	const handleAll = () => navigate({ view: "discover", tab: "find" });
	return (
		<>
			<section className="grid gap-1">
				<SectionHead title="Trending live now" live>
					<Button size="sm" onClick={handleAll}>
						All live streams
						<Icon name="arrowr" />
					</Button>
				</SectionHead>
				{failed ? (
					<DiscoveryNote retry>
						Live streams can't be loaded right now. Check your connection and try again.
					</DiscoveryNote>
				) : !ready ? (
					<LiveStageSkeleton />
				) : trending.length ? (
					<LiveStage rows={trending} />
				) : (
					<DiscoveryNote>
						Nobody big is live right now. Save a streamer below and Cutsy clips them the
						moment they go live.
					</DiscoveryNote>
				)}
			</section>
			<section className="grid gap-1">
				<SectionHead
					title="Famous streamers"
					sub="Save one and it's clipped when they go live."
				>
					<Button size="sm" icon="search" onClick={handleAll}>
						Find any streamer
					</Button>
				</SectionHead>
				{famous.error && !famous.data ? (
					<DiscoveryNote retry>Famous streamers can't be loaded right now.</DiscoveryNote>
				) : !famous.data ? (
					<FamousGridSkeleton />
				) : (
					<div className={FAMOUS_GRID}>
						{offline.map((row) => (
							<FamousCard key={row.key} row={row} />
						))}
					</div>
				)}
			</section>
		</>
	);
};

const CAMPAIGN_GRID = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3";

const HomeCampaigns = () => {
	const campaigns = useCampaignListing();
	if (campaigns.error && !campaigns.data) return null;
	const rows = campaigns.data;
	return (
		<section className="grid gap-1">
			<SectionHead title="Campaigns paying now" sub="Paid per view.">
				<Button size="sm" onClick={() => navigate({ view: "campaigns", tab: "find" })}>
					{rows ? `All ${rows.length} campaigns` : "All campaigns"}
					<Icon name="arrowr" />
				</Button>
			</SectionHead>
			{rows ? (
				<div className={CAMPAIGN_GRID}>
					{rows.slice(0, 4).map((row) => (
						<CampaignCard key={row.id} row={row} />
					))}
				</div>
			) : (
				<CampaignGridSkeleton count={4} className={CAMPAIGN_GRID} />
			)}
		</section>
	);
};

const overviewOf = (data: Snapshot, creators: CreatorRow[]) => {
	const now = Date.now();
	const today = dayKey(now);
	const cutoff = now - 14 * DAY;
	const videos: Snapshot["jobs"] = [];
	const jobDay = new Map<string, string>();
	const jobCreator = new Map<string, string>();
	const creatorStats = new Map<
		string,
		{ videos: number; clips: number; clipsToday: number }
	>();
	let recording = 0;
	let working = 0;
	let videos14 = 0;

	for (const job of data.jobs) {
		if (job.kind !== "file" && job.kind !== "url" && job.kind !== "live") continue;
		videos.push(job);
		jobDay.set(job.id, dayKey(job.createdAt));
		if (job.createdAt > cutoff) videos14++;
		if (job.kind === "live" && job.state === "running") recording++;
		else if (job.kind !== "live" && (job.state === "queued" || job.state === "running"))
			working++;
		const cid = job.options.creatorId;
		if (cid) {
			jobCreator.set(job.id, cid);
			const s = creatorStats.get(cid) ?? { videos: 0, clips: 0, clipsToday: 0 };
			s.videos++;
			creatorStats.set(cid, s);
		}
	}

	const dayCounts = new Map<string, number>();
	let total = 0;
	let clipsToday = 0;
	for (const clip of data.clips) {
		if (clip.state !== "succeeded") continue;
		const day = jobDay.get(clip.jobId);
		if (!day) continue;
		total++;
		dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
		if (day === today) clipsToday++;
		const cid = jobCreator.get(clip.jobId);
		if (cid) {
			const s = creatorStats.get(cid);
			if (s) {
				s.clips++;
				if (day === today) s.clipsToday++;
			}
		}
	}

	let clips14 = 0;
	const bars: Bar[] = Array.from({ length: 14 }, (_, index) => {
		const time = now - (13 - index) * DAY;
		const key = dayKey(time);
		const value = dayCounts.get(key) ?? 0;
		clips14 += value;
		const label =
			index === 13
				? "Today"
				: new Date(time).toLocaleDateString([], { day: "numeric", month: "short" });
		return {
			key,
			label,
			value,
			detail: `${label}: ${value} clip${value === 1 ? "" : "s"} made`,
		};
	});

	const perCreator = creators.map((creator) => ({
		creator,
		...(creatorStats.get(creator.id) ?? { videos: 0, clips: 0, clipsToday: 0 }),
	}));

	return {
		recording,
		clipsToday,
		working,
		total,
		videos: videos.length,
		bars,
		perCreator,
		clips14,
		videos14,
	};
};

const Tile = ({
	icon,
	value,
	label,
}: {
	icon: IconName;
	value: number;
	label: string;
}) => (
	<Card className="flex items-center gap-3 p-4">
		<span className="grid size-9 place-items-center rounded-xl bg-strong">
			<Icon name={icon} className="size-4" />
		</span>
		<span className="grid leading-tight">
			<b className="text-xl font-semibold tabular-nums">{value}</b>
			<span className="text-xs text-dim">{label}</span>
		</span>
	</Card>
);

const Kpi = ({ value, label }: { value: string; label: string }) => (
	<div className="grid text-right leading-tight">
		<b className="text-base font-semibold tabular-nums">{value}</b>
		<span className="text-[11px] text-dim">{label}</span>
	</div>
);

type Step = { title: string; text: string; onClick: () => void };

const focusComposer = () =>
	document.querySelector<HTMLInputElement>("[data-composer-link]")?.focus();

const Overview = () => {
	const data = useSnapshot();
	const creators = useCreators().data ?? [];
	const usage = useUsage().data;
	if (!data) return null;
	const overview = overviewOf(data, creators);
	const steps = (
		[
			!creators.length && {
				title: "Add your first streamer",
				text: "Give each streamer their own workspace, settings and folder.",
				onClick: () => setShell({ newStreamer: true }),
			},
			!overview.videos && {
				title: "Make your first clips",
				text: "Paste a video link in the box above.",
				onClick: focusComposer,
			},
			usage &&
				!usage.ready && {
					title: "Set up the AI",
					text: "Cutsy needs a working AI key to pick moments and write captions.",
					onClick: () => navigate({ view: "ai" }),
				},
			creators.length &&
				!creators.some((creator) => creator.auto_watch) && {
					title: "Turn on auto-record",
					text: "Record on its own whenever a streamer goes live.",
					onClick: () => navigate({ view: "creator", id: creators[0]!.id, tab: "setup" }),
				},
		] as const
	).filter((s): s is Step => Boolean(s));

	return (
		<div className="grid gap-4">
			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				<Tile icon="radio" value={overview.recording} label="Recording now" />
				<Tile icon="scissors" value={overview.clipsToday} label="Clips today" />
				<Tile icon="clock" value={overview.working} label="Videos in progress" />
				<Tile icon="film" value={overview.total} label="Clips in total" />
			</div>
			<Card className="p-5">
				<div className="mb-3 flex flex-wrap items-start justify-between gap-4">
					<div>
						<h2 className="text-[15px] font-semibold">Clips made</h2>
						<p className="text-xs text-dim">Last 14 days</p>
					</div>
					<div className="flex gap-6">
						<Kpi value={String(overview.clips14)} label="Clips made" />
						<Kpi value={String(overview.videos14)} label="Videos" />
						<Kpi value={formatCount(usage?.today_calls ?? 0)} label="AI calls today" />
					</div>
				</div>
				<BarChart
					bars={overview.bars}
					label="Clips made per day, last 14 days"
					emptyText="No clips in the last 14 days yet"
				/>
			</Card>
			{steps.length > 0 && (
				<Card className="p-5">
					<h2 className="mb-3 text-[15px] font-semibold">Next steps</h2>
					<div className="grid gap-2 md:grid-cols-2">
						{steps.map((step, index) => (
							<button
								key={step.title}
								type="button"
								onClick={step.onClick}
								className="flex items-center gap-3 rounded-xl border border-line p-3 text-left hover:bg-muted"
							>
								<span className="grid size-7 flex-none place-items-center rounded-full bg-strong text-xs font-semibold">
									{index + 1}
								</span>
								<span className="grid min-w-0 flex-1">
									<b className="text-[13px] font-semibold">{step.title}</b>
									<span className="text-xs text-dim">{step.text}</span>
								</span>
								<Icon name="arrowr" className="size-4 text-dim" />
							</button>
						))}
					</div>
				</Card>
			)}
			<Card className="p-5">
				<h2 className="mb-3 text-[15px] font-semibold">Streamers</h2>
				{overview.perCreator.length ? (
					<div className="-mx-1 overflow-x-auto px-1">
						<table className="w-full text-left text-[13px]">
							<thead className="text-xs text-dim">
								<tr className="border-b border-line">
									<th className="py-2 font-medium">Streamer</th>
									<th className="py-2 font-medium">Status</th>
									<th className="py-2 font-medium">Auto-record</th>
									<th className="py-2 text-right font-medium">Clips today</th>
									<th className="py-2 text-right font-medium">Videos</th>
								</tr>
							</thead>
							<tbody>
								{overview.perCreator.map((row) => (
									<tr key={row.creator.id} className="border-b border-line last:border-0">
										<td className="py-2">
											<button
												type="button"
												onClick={() =>
													navigate({ view: "creator", id: row.creator.id, tab: "clips" })
												}
												className="flex items-center gap-2 font-medium hover:underline"
											>
												<CreatorAvatar creator={row.creator} />
												{row.creator.name}
											</button>
										</td>
										<td className="py-2">
											{row.creator.live_job ? (
												<Pill tone="solid">
													<LiveDot className="bg-ink" />
													Recording
												</Pill>
											) : liveOn(row.creator).length ? (
												<Pill tone="outline">Live</Pill>
											) : (
												<Pill>Idle</Pill>
											)}
										</td>
										<td className="py-2 text-dim">
											{row.creator.auto_watch ? "On" : "Off"}
										</td>
										<td className="py-2 text-right tabular-nums">
											{row.clipsToday} <span className="text-faint">/ {row.clips}</span>
										</td>
										<td className="py-2 text-right tabular-nums">{row.videos}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<Empty
						icon="users"
						title="No streamers yet"
						action={
							<Button
								size="sm"
								icon="plus"
								onClick={() => setShell({ newStreamer: true })}
							>
								New streamer
							</Button>
						}
					>
						Add one to give each streamer their own workspace.
					</Empty>
				)}
			</Card>
		</div>
	);
};

export const Home = () => (
	<Page className="grid gap-9">
		<section className="grid justify-items-center gap-2 pt-6 text-center">
			<h2 className="text-[30px] font-semibold tracking-tight text-balance">
				What do you want to clip today?
			</h2>
			<p className="text-sm text-dim">
				Paste a link or drop in videos. You get captioned shorts back.
			</p>
			<div className="mt-4 w-full max-w-[820px] text-left">
				<Composer variant="hero" />
			</div>
		</section>
		<HomeLive />
		<HomeCampaigns />
		<Overview />
	</Page>
);
