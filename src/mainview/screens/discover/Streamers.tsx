import { useRef, useState, type ChangeEvent } from "react";
import type { DiscoveryRow } from "../../../shared/discover";
import { api } from "../../lib/api";
import { navigate, setShell, useRoute, useSnapshot } from "../../lib/store";
import { cx } from "../../lib/cx";
import {
	Button,
	Card,
	Empty,
	Icon,
	LiveDot,
	Pill,
	SectionHead,
	Select,
	Skeleton,
} from "../../ui/kit";
import { CreatorAvatar } from "../../app/CreatorAvatar";
import { formatCount, liveOn, useCampaignLibrary, useCreators } from "../../app/data";
import {
	CardGridSkeleton,
	DiscoveryNote,
	FamousCard,
	LiveStage,
	LiveStreamCard,
	retryDiscovery,
	trendingRows,
	useDiscoverCatalog,
	useFamous,
	useLiveStreams,
} from "./parts";

const SEARCH_DELAY = 350;

type Search =
	| { state: "idle" }
	| { state: "busy" }
	| { state: "error"; text: string }
	| { state: "done"; rows: DiscoveryRow[] };

const Chip = ({
	active,
	onClick,
	children,
}: {
	active: boolean;
	onClick: () => void;
	children: string;
}) => (
	<button
		type="button"
		aria-pressed={active}
		onClick={onClick}
		className={cx("h-8 rounded-full border px-3 text-xs font-medium transition-colors", {
			"border-fg bg-fg text-ink": active,
			"border-line text-dim hover:bg-muted hover:text-text": !active,
		})}
	>
		{children}
	</button>
);

const LiveGrid = ({ rows }: { rows: DiscoveryRow[] }) => (
	<div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
		{rows.map((row) => (
			<LiveStreamCard key={row.key} row={row} />
		))}
	</div>
);
const FamousGrid = ({ rows }: { rows: DiscoveryRow[] }) => (
	<div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
		{rows.map((row) => (
			<FamousCard key={row.key} row={row} />
		))}
	</div>
);

const SearchResults = ({ query, search }: { query: string; search: Search }) => {
	if (search.state === "idle") return null;
	return (
		<section>
			<SectionHead title={`Results for "${query.trim()}"`} />
			{search.state === "busy" && <DiscoveryNote>Searching</DiscoveryNote>}
			{search.state === "error" && <DiscoveryNote>{search.text}</DiscoveryNote>}
			{search.state === "done" && !search.rows.length && (
				<DiscoveryNote>
					No streamer found with that name. Try their channel name as it is on Twitch or
					Kick.
				</DiscoveryNote>
			)}
			{search.state === "done" && search.rows.length > 0 && (
				<div className="grid gap-3.5">
					<LiveGrid rows={search.rows.filter((row) => row.live)} />
					<FamousGrid rows={search.rows.filter((row) => !row.live)} />
				</div>
			)}
		</section>
	);
};

const FindStreamers = () => {
	const [query, setQuery] = useState("");
	const [search, setSearch] = useState<Search>({ state: "idle" });
	const [kind, setKind] = useState<"gaming" | "all">("gaming");
	const [lang, setLang] = useState("en");
	const [group, setGroup] = useState("all");
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const sequence = useRef(0);
	const famous = useFamous();
	const live = useLiveStreams(lang, kind);
	const catalog = useDiscoverCatalog().data;
	const trending = trendingRows(famous.data ?? [], live.data ?? []);
	const offline = (famous.data ?? []).filter(
		(row) => !row.live && (group === "all" || row.group === group),
	);
	const languages = Object.entries(
		catalog?.langs ?? { en: "English", any: "Any language" },
	);
	const groups = [["all", "All"], ...Object.entries(catalog?.groups ?? {})];

	const handleQuery = (event: ChangeEvent<HTMLInputElement>) => {
		const value = event.target.value;
		setQuery(value);
		clearTimeout(timer.current);
		const current = ++sequence.current;
		if (value.replace(/[^a-z0-9]/gi, "").length < 2) return setSearch({ state: "idle" });
		setSearch({ state: "busy" });
		timer.current = setTimeout(async () => {
			try {
				const rows = (await api.discovery({ action: "search", query: value.trim() })) as
					| DiscoveryRow[]
					| null;
				if (current === sequence.current) setSearch({ state: "done", rows: rows ?? [] });
			} catch (error) {
				if (current === sequence.current)
					setSearch({
						state: "error",
						text: error instanceof Error ? error.message : String(error),
					});
			}
		}, SEARCH_DELAY);
	};

	return (
		<div className="grid gap-9">
			<div className="flex flex-wrap items-center gap-3">
				<label className="flex h-10 min-w-[260px] flex-1 items-center gap-2 rounded-full border border-line bg-muted px-4 focus-within:border-line-2">
					<Icon name="search" className="size-4 text-dim" />
					<input
						type="search"
						value={query}
						onChange={handleQuery}
						autoComplete="off"
						aria-label="Search streamers"
						placeholder="Search any streamer: Kai Cenat, IShowSpeed, Marlon"
						className="h-full flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
					/>
				</label>
				<div className="flex items-center gap-2">
					<Chip active={kind === "gaming"} onClick={() => setKind("gaming")}>
						Gaming
					</Chip>
					<Chip active={kind === "all"} onClick={() => setKind("all")}>
						Everything
					</Chip>
					<Select
						label="Language"
						value={lang}
						onChange={setLang}
						options={languages.map(([value, label]) => ({ value, label }))}
						className="w-40"
					/>
					<Button
						size="sm"
						onClick={retryDiscovery}
						disabled={live.loading || famous.loading}
					>
						Refresh
					</Button>
				</div>
			</div>
			<SearchResults query={query} search={search} />
			<section>
				<SectionHead title="Trending live now" sub="Pick one to watch." live />
				{live.error && !trending.length ? (
					<DiscoveryNote retry>
						Live streams can't be loaded right now. Check your connection and try again.
					</DiscoveryNote>
				) : !live.data && !trending.length ? (
					<Skeleton className="aspect-[16/7]" />
				) : trending.length ? (
					<LiveStage
						rows={trending}
						moreAction={
							trending.length > 7 ? (
								<span className="px-1 text-xs text-dim">
									{trending.length - 7} more live below
								</span>
							) : undefined
						}
					/>
				) : (
					<DiscoveryNote>Nobody is live in this language right now.</DiscoveryNote>
				)}
			</section>
			{(trending.length > 0 || (!live.data && !live.error)) && (
				<section>
					<SectionHead title="All live streams" />
					{trending.length ? (
						<LiveGrid rows={trending} />
					) : (
						<CardGridSkeleton count={6} tall />
					)}
				</section>
			)}
			<section>
				<SectionHead
					title="Famous streamers"
					sub="Save one and it's clipped when they go live."
				>
					{groups.map(([key, label]) => (
						<Chip key={key} active={group === key} onClick={() => setGroup(key!)}>
							{label!}
						</Chip>
					))}
				</SectionHead>
				{famous.error && !famous.data ? (
					<DiscoveryNote retry>Famous streamers can't be loaded right now.</DiscoveryNote>
				) : !famous.data ? (
					<CardGridSkeleton count={8} />
				) : offline.length ? (
					<FamousGrid rows={offline} />
				) : (
					<DiscoveryNote>
						Everyone in this group is live right now. They're in Trending live now above.
					</DiscoveryNote>
				)}
			</section>
		</div>
	);
};

const MyStreamers = () => {
	const creators = useCreators().data ?? [];
	const data = useSnapshot();
	const library = useCampaignLibrary().data?.campaigns ?? [];
	const handleNew = () => setShell({ newStreamer: true });
	const sorted = [...creators].sort(
		(a, b) =>
			Number(Boolean(b.live_job)) - Number(Boolean(a.live_job)) ||
			liveOn(b).length - liveOn(a).length ||
			a.name.localeCompare(b.name),
	);
	if (!sorted.length)
		return (
			<Empty
				icon="users"
				title="No streamers yet"
				action={
					<Button
						variant="primary"
						icon="search"
						onClick={() => navigate({ view: "discover", tab: "find" })}
					>
						Find streamers
					</Button>
				}
			>
				Find one and Cutsy clips them every time they go live.
			</Empty>
		);
	const campaignByKey = new Map(library.map((entry) => [entry.key, entry]));
	const jobCountByCreator = new Map<string, number>();
	const creatorByJob = new Map<string, string>();
	for (const job of data?.jobs ?? []) {
		if (job.kind === "render" || !job.options.creatorId) continue;
		creatorByJob.set(job.id, job.options.creatorId);
		jobCountByCreator.set(
			job.options.creatorId,
			(jobCountByCreator.get(job.options.creatorId) ?? 0) + 1,
		);
	}
	const clipCountByCreator = new Map<string, number>();
	for (const clip of data?.clips ?? []) {
		if (clip.state !== "succeeded") continue;
		const cid = creatorByJob.get(clip.jobId);
		if (cid) clipCountByCreator.set(cid, (clipCountByCreator.get(cid) ?? 0) + 1);
	}
	return (
		<div className="grid gap-3">
			<div className="flex items-center justify-between">
				<b className="text-sm font-semibold">
					{sorted.length} streamer{sorted.length === 1 ? "" : "s"}
				</b>
				<Button size="sm" icon="plus" onClick={handleNew}>
					Add by link
				</Button>
			</div>
			<Card className="overflow-x-auto">
				<table className="w-full text-left text-[13px]">
					<thead className="text-xs text-dim">
						<tr className="border-b border-line">
							{["Streamer", "Now", "Auto-record", "Campaign"].map((head) => (
								<th key={head} className="px-4 py-2.5 font-medium">
									{head}
								</th>
							))}
							<th className="px-4 py-2.5 text-right font-medium">Videos</th>
							<th className="px-4 py-2.5 text-right font-medium">Clips</th>
							<th className="w-8" aria-label="Actions" />
						</tr>
					</thead>
					<tbody>
						{sorted.map((creator) => {
							const live = liveOn(creator);
							const campaign = campaignByKey.get(creator.campaign_use);
							const handleOpen = () =>
								navigate({ view: "creator", id: creator.id, tab: "clips" });
							return (
								<tr
									key={creator.id}
									tabIndex={0}
									onClick={handleOpen}
									onKeyDown={(event) => event.key === "Enter" && handleOpen()}
									aria-label={`Open ${creator.name}`}
									className="cursor-default border-b border-line last:border-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
								>
									<td className="px-4 py-2.5">
										<span className="flex items-center gap-2.5 font-medium">
											<CreatorAvatar creator={creator} className="size-7 text-[11px]" />
											{creator.name}
										</span>
									</td>
									<td className="px-4 py-2.5">
										{creator.live_job ? (
											<Pill tone="solid">
												<LiveDot className="bg-ink" />
												Recording
											</Pill>
										) : live.length ? (
											<Pill tone="outline">
												<LiveDot />
												Live
												{live[0]![1].viewers
													? `, ${formatCount(live[0]![1].viewers)}`
													: ""}
											</Pill>
										) : (
											<span className="text-dim">Offline</span>
										)}
									</td>
									<td className="px-4 py-2.5">
										{creator.auto_watch ? (
											<span className="flex items-center gap-1">
												<Icon name="check" className="size-3.5" />
												On
											</span>
										) : (
											<span className="text-faint">Off</span>
										)}
									</td>
									<td className="px-4 py-2.5">
										{campaign ? campaign.name : <span className="text-faint">None</span>}
									</td>
									<td className="px-4 py-2.5 text-right tabular-nums">
										{jobCountByCreator.get(creator.id) ?? 0}
									</td>
									<td className="px-4 py-2.5 text-right tabular-nums">
										{clipCountByCreator.get(creator.id) ?? 0}
									</td>
									<td className="pr-3 text-dim">
										<Icon name="arrowr" className="size-4" />
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</Card>
		</div>
	);
};

export const Streamers = () => {
	const route = useRoute();
	return (
		<div className="mx-auto w-full max-w-[1180px] px-7 pt-5 pb-14">
			{route.tab === "mine" ? <MyStreamers /> : <FindStreamers />}
		</div>
	);
};
