import { CampaignTile } from "./CampaignTile";
export { money, payText } from "./CampaignTile";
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

/* One campaign that pays per view: what it pays, budget left, and a way to add it. */
export const CampaignCard = ({ row }: { row: CampaignListing }) => {
	const library = useCampaignLibrary().data?.campaigns ?? [];
	const mine = library.find((entry) => entry.id === row.id);
	const [busy, setBusy] = useState(false);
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
		<CampaignTile
			row={row}
			image={<RemoteImage path={row.thumb} className="size-full" />}
			logo={row.logo && <RemoteImage path={row.logo} className="size-4 rounded-full" />}
		>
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
		</CampaignTile>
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
