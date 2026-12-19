import { useState } from "react";
import type { CampaignRecord } from "../../../shared/creators";
import { navigate, useRoute, useSnapshot } from "../../lib/store";
import { cx } from "../../lib/cx";
import { Button, Card, Empty, Icon, Select } from "../../ui/kit";
import { jobCampaignKey, useCampaignLibrary, type CampaignUsage } from "../../app/data";
import { CardGridSkeleton, DiscoveryNote } from "../discover/parts";
import {
	CampaignBadge,
	CampaignCard,
	retryCampaigns,
	useCampaignListing,
	type CampaignListing,
} from "./parts";
import { CampaignDetailsDialog, CampaignPage } from "./CampaignPage";

const SORTS: Record<string, (a: CampaignListing, b: CampaignListing) => number> = {
	rate: (a, b) => b.rate - a.rate,
	left: (a, b) => b.left - a.left,
	new: (a, b) => b.launched - a.launched,
};

type Step = {
	icon: "money" | "check" | "scissors" | "cal";
	title: string;
	text: string;
	got: string;
	done: boolean;
};

/* Where the user is in the campaign flow: pick, set up, make clips, post. Hidden once all is done. */
const CampaignFlow = ({ library }: { library: CampaignRecord[] }) => {
	const data = useSnapshot();
	const keys = new Set(library.map((entry) => entry.key));
	const jobIds = new Set(
		(data?.jobs ?? [])
			.filter((job) => keys.has(jobCampaignKey(job)))
			.map((job) => job.id),
	);
	const made = (data?.clips ?? []).filter(
		(clip) => jobIds.has(clip.jobId) && clip.state === "succeeded",
	).length;
	const ready = library.some((entry) => entry.ready !== false);
	const steps: Step[] = [
		{
			icon: "money",
			title: "Pick",
			text: "A brand pays you for every 1,000 views your clips get.",
			got: library.length ? `${library.length} picked` : "",
			done: library.length > 0,
		},
		{
			icon: "check",
			title: "Set it up",
			text: "Add its logo and hashtags, then turn it on.",
			got: ready ? "Ready" : "",
			done: ready,
		},
		{
			icon: "scissors",
			title: "Make clips",
			text: "From a live stream or a video. Cutsy picks the best moments.",
			got: made ? `${made} made` : "",
			done: made > 0,
		},
		{
			icon: "cal",
			title: "Post",
			text: "Download the clips and post them yourself. Posting from Cutsy isn't available yet.",
			got: "",
			done: false,
		},
	];
	const next = steps.findIndex((step) => !step.done);
	if (next < 0 || next === steps.length - 1) return null;
	return (
		<ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
			{steps.map((step, index) => (
				<li
					key={step.title}
					title={step.text}
					className={cx("flex items-start gap-3 rounded-2xl border p-3", {
						"border-fg bg-muted": index === next,
						"border-line": index !== next,
						"opacity-60": step.done,
					})}
				>
					<span className="grid size-8 flex-none place-items-center rounded-full bg-strong">
						<Icon name={step.done ? "check" : step.icon} className="size-4" />
					</span>
					<span className="grid gap-0.5">
						<b className="text-[13px] font-semibold">
							{index + 1}. {step.title}
						</b>
						<span className="text-xs text-dim">{step.got || step.text}</span>
					</span>
				</li>
			))}
		</ol>
	);
};

const FindCampaigns = () => {
	const listing = useCampaignListing();
	const library = useCampaignLibrary().data?.campaigns ?? [];
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState("popular");
	const term = query.trim().toLowerCase();
	const rows = (listing.data ?? []).filter(
		(row) =>
			!term ||
			`${row.title} ${row.brand} ${row.category} ${row.about}`
				.toLowerCase()
				.includes(term),
	);
	const sorted = SORTS[sort] ? [...rows].sort(SORTS[sort]) : rows;
	return (
		<div className="grid gap-5">
			<CampaignFlow library={library} />
			<div className="flex flex-wrap items-center gap-3">
				<label className="flex h-10 min-w-[240px] flex-1 items-center gap-2 rounded-full border border-line bg-muted px-4 focus-within:border-line-2">
					<Icon name="search" className="size-4 text-dim" />
					<input
						type="search"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						autoComplete="off"
						aria-label="Search campaigns"
						placeholder="Search campaigns or brands"
						className="h-full flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
					/>
				</label>
				<Select
					label="Sort campaigns"
					value={sort}
					onChange={setSort}
					className="w-44"
					options={[
						{ value: "popular", label: "Most popular" },
						{ value: "rate", label: "Highest pay" },
						{ value: "left", label: "Most budget left" },
						{ value: "new", label: "Newest" },
					]}
				/>
				{listing.data && (
					<span className="text-xs text-dim">
						{listing.data.length} campaigns, paid per 1K views on Content Rewards
					</span>
				)}
			</div>
			{listing.error && !listing.data ? (
				<DiscoveryNote>
					Campaigns can't be loaded right now. Check your connection, then try again.
				</DiscoveryNote>
			) : !listing.data ? (
				<CardGridSkeleton count={6} tall />
			) : sorted.length ? (
				<div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
					{sorted.map((row) => (
						<CampaignCard key={row.id} row={row} />
					))}
				</div>
			) : (
				<DiscoveryNote>No campaign matches that search.</DiscoveryNote>
			)}
			{listing.error && !listing.data && (
				<div>
					<Button size="sm" onClick={retryCampaigns}>
						Try again
					</Button>
				</div>
			)}
		</div>
	);
};

const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
const EMPTY_USAGE: CampaignUsage = {
	streamers: [],
	videos: 0,
	clips: 0,
	posted: 0,
	planned: 0,
};

export const NewCampaignButton = () => {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button size="sm" icon="plus" onClick={() => setOpen(true)}>
				Add by hand
			</Button>
			{open && <CampaignDetailsDialog onClose={() => setOpen(false)} />}
		</>
	);
};

const MyCampaigns = () => {
	const library = useCampaignLibrary().data;
	const list = library?.campaigns ?? [];
	if (!library) return null;
	if (!list.length)
		return (
			<Empty
				icon="money"
				title="No campaigns yet"
				action={
					<div className="flex gap-2">
						<Button
							variant="primary"
							icon="search"
							onClick={() => navigate({ view: "campaigns", tab: "find" })}
						>
							Find campaigns
						</Button>
						<NewCampaignButton />
					</div>
				}
			>
				Find one that pays per view, add it, and set it up once.
			</Empty>
		);
	return (
		<div className="grid gap-3">
			<div className="flex items-center justify-between">
				<b className="text-sm font-semibold">
					{list.length} campaign{list.length === 1 ? "" : "s"}
				</b>
				<NewCampaignButton />
			</div>
			<Card className="overflow-x-auto">
				<table className="w-full text-left text-[13px]">
					<thead className="text-xs text-dim">
						<tr className="border-b border-line">
							<th className="px-4 py-2.5 font-medium">Campaign</th>
							<th className="px-4 py-2.5 font-medium">Pay</th>
							<th className="px-4 py-2.5 font-medium">Used by</th>
							<th className="px-4 py-2.5 text-right font-medium">Videos</th>
							<th className="px-4 py-2.5 text-right font-medium">Clips</th>
							<th className="px-4 py-2.5 font-medium">Status</th>
							<th className="w-8" aria-label="Actions" />
						</tr>
					</thead>
					<tbody>
						{list.map((entry) => {
							const usage = library.usage[entry.key] ?? EMPTY_USAGE;
							const rate = Number(entry.rate) || 0;
							const handleOpen = () => navigate({ view: "campaigns", tab: entry.key });
							return (
								<tr
									key={entry.key}
									tabIndex={0}
									onClick={handleOpen}
									onKeyDown={(event) => event.key === "Enter" && handleOpen()}
									aria-label={`Open ${entry.name}`}
									className="cursor-default border-b border-line last:border-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
								>
									<td className="px-4 py-2.5">
										<span className="flex items-center gap-2.5 font-medium">
											<CampaignBadge campaign={entry} className="size-7 text-[11px]" />
											{entry.name}
										</span>
									</td>
									<td className="px-4 py-2.5 whitespace-nowrap">
										{rate ? `${usd(rate)} / 1K` : "None"}
									</td>
									<td className="px-4 py-2.5">
										{usage.streamers.length ? (
											usage.streamers.map((item) => item.name).join(", ")
										) : (
											<span className="text-faint">Not used yet</span>
										)}
									</td>
									<td className="px-4 py-2.5 text-right tabular-nums">{usage.videos}</td>
									<td className="px-4 py-2.5 text-right tabular-nums">{usage.clips}</td>
									<td className="px-4 py-2.5">
										{entry.ready === false ? (
											<span className="font-medium">Needs setup</span>
										) : (
											<span className="flex items-center gap-1">
												<Icon name="check" className="size-3.5" />
												Ready
											</span>
										)}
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

export const Campaigns = () => {
	const route = useRoute();
	const tab = route.tab ?? "find";
	return (
		<div className="mx-auto w-full max-w-[1180px] px-7 pt-5 pb-14">
			{tab === "find" ? (
				<FindCampaigns />
			) : tab === "mine" ? (
				<MyCampaigns />
			) : (
				<CampaignPage key={tab} campaignKey={tab} />
			)}
		</div>
	);
};
