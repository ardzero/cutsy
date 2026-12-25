import { useState } from "react";
import type { CampaignListing } from "../../../shared/campaigns";
import { api } from "../../lib/api";
import { useLive, invalidateResources } from "../../lib/resource";
import { navigate, toast, errorText } from "../../lib/store";
import { cn } from "cn";
import {
	Button,
	Icon,
	Skeleton,
	Skeletons,
	SkeletonText,
	buttonClass,
} from "../../ui/kit";
import { useCampaignLibrary, type CampaignUsage } from "../../app/data";
import { RemoteImage } from "../discover/parts";

export const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
export const EMPTY_USAGE: CampaignUsage = {
	streamers: [],
	videos: 0,
	clips: 0,
};

export type { CampaignListing };

export const useCampaignListing = () =>
	useLive("campaigns:list", async () => {
		const rows = await api.campaign({ action: "list" });
		return Array.isArray(rows) ? rows : [];
	});
export const retryCampaignLibrary = () =>
	invalidateResources("snapshot:campaign-library");
export const retryCampaigns = () => invalidateResources("campaigns:");

export const money = (n: number) => {
	if (n >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
	if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "")}K`;
	return `$${Math.round(n)}`;
};
export const payText = (row: CampaignListing) =>
	row.pool
		? `${money(row.budget)} prize pool`
		: `$${row.rate.toFixed(2).replace(/\.00$/, "")} per 1K views`;

/* One campaign that pays per view: what it pays, budget left, and a way to add it. */
export const CampaignCard = ({ row }: { row: CampaignListing }) => {
	const library = useCampaignLibrary().data?.campaigns ?? [];
	const mine = library.find((entry) => entry.id === row.id);
	const [busy, setBusy] = useState(false);
	const spentPercent = Math.max(
		2,
		Math.min(100, row.budget ? (row.spent / row.budget) * 100 : 0),
	);
	const handleAdd = async () => {
		setBusy(true);
		try {
			const added = await api.creator({
				action: "addCampaign",
				data: { id: row.id },
			});
			invalidateResources("snapshot:");
			toast(
				`${row.title} is in your campaigns. Set it up once and it's ready to use.`,
				"ok",
			);
			if (added?.campaign?.key) navigate({ view: "campaigns", tab: added.campaign.key });
		} catch (error) {
			toast(errorText(error), "error");
		}
		setBusy(false);
	};
	const handleOpen = () => mine && navigate({ view: "campaigns", tab: mine.key });
	return (
		<article className="flex flex-col overflow-hidden rounded-2xl border border-line bg-muted">
			<div className="relative aspect-[16/8] overflow-hidden">
				<RemoteImage path={row.thumb} className="size-full" />
				<span className="absolute top-2 left-2 rounded-md bg-fg px-2 py-0.5 text-[11px] font-semibold text-ink">
					{payText(row)}
				</span>
			</div>
			<div className="flex flex-1 flex-col gap-2 p-3">
				<div className="flex items-center gap-1.5 text-xs text-dim">
					{row.logo && <RemoteImage path={row.logo} className="size-4 rounded-full" />}
					<span className="truncate">{row.brand}</span>
					{row.verified && <Icon name="check" className="size-3" />}
				</div>
				<b className="line-clamp-1 text-[13px] font-semibold" title={row.title}>
					{row.title}
				</b>
				<p className="line-clamp-2 text-xs text-dim" title={row.about}>
					{row.about}
				</p>
				<div
					className="h-1 overflow-hidden rounded-full bg-strong"
					// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- custom-styled budget meter bar
					role="meter"
					aria-label="Budget spent"
					aria-valuenow={Math.round(spentPercent)}
					aria-valuemin={0}
					aria-valuemax={100}
				>
					<i
						className="block h-full rounded-full bg-fg"
						style={{ width: `${spentPercent}%` }}
					/>
				</div>
				<div className="flex justify-between gap-2 text-[11px] text-dim">
					<span className="whitespace-nowrap">
						<b className="text-text">{money(row.left)}</b> left of {money(row.budget)}
					</span>
					<span className="truncate">{row.platforms.join(", ")}</span>
				</div>
				<div className="mt-auto flex gap-2 pt-1">
					<a
						href={row.url}
						target="_blank"
						rel="noreferrer"
						className={buttonClass("default", "sm")}
					>
						{row.apply ? "Apply" : "Open"}
						<Icon name="upright" />
					</a>
					{mine ? (
						<Button
							size="sm"
							icon={mine.ready === false ? "settings" : "check"}
							onClick={handleOpen}
							className="flex-1"
						>
							{mine.ready === false ? "Set it up" : "Added"}
						</Button>
					) : (
						<Button
							size="sm"
							variant="primary"
							icon="plus"
							disabled={busy}
							onClick={handleAdd}
							aria-label={`Add ${row.title} to my campaigns`}
							title="Add to my campaigns"
							className="flex-1"
						>
							Add
						</Button>
					)}
				</div>
			</div>
		</article>
	);
};

/* A placeholder with the same shape as CampaignCard. */
export const CampaignGridSkeleton = ({
	count,
	className,
}: {
	count: number;
	className: string;
}) => (
	<Skeletons label="Loading campaigns" count={count} className={className}>
		<div className="overflow-hidden rounded-2xl border border-line bg-muted">
			<Skeleton className="aspect-[16/8] rounded-none bg-strong" />
			<div className="grid gap-2 p-3">
				<SkeletonText className="w-24 text-xs" />
				<SkeletonText className="w-3/4 text-[13px]" />
				<div>
					<SkeletonText className="text-xs" />
					<SkeletonText className="w-2/3 text-xs" />
				</div>
				<Skeleton className="h-1 rounded-full bg-strong" />
				<SkeletonText className="w-1/2 text-[11px]" />
				<div className="flex gap-2 pt-1">
					<Skeleton className="h-8 w-20 rounded-lg bg-strong" />
					<Skeleton className="h-8 flex-1 rounded-lg bg-strong" />
				</div>
			</div>
		</div>
	</Skeletons>
);

const isMovie = (file: unknown) => /\.(mp4|mov|webm)$/i.test(String(file || ""));

/* A campaign's logo, or its first letter when it has none. */
export const CampaignBadge = ({
	campaign,
	className = "size-8 text-xs",
}: {
	campaign: { key: string; name: string; logo?: unknown };
	className?: string;
}) => {
	const hasLogo = Boolean(campaign.logo) && !isMovie(campaign.logo);
	const { data } = useLive(
		hasLogo ? `snapshot:campaign-logo:${campaign.key}:${String(campaign.logo)}` : null,
		async () => {
			const picture = await api.creator({ action: "logoFile", key: campaign.key });
			return `data:${picture.type};base64,${picture.data}`;
		},
	);
	if (data)
		return (
			<img
				src={data}
				alt=""
				className={cn("flex-none rounded-lg bg-muted object-contain", className)}
			/>
		);
	return (
		<span
			aria-hidden="true"
			className={cn(
				"grid flex-none place-items-center rounded-lg bg-strong font-bold",
				className,
			)}
		>
			{campaign.name.trim().slice(0, 1).toUpperCase()}
		</span>
	);
};
