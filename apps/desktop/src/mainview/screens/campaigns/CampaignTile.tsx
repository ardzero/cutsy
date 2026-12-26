import type { ReactNode } from "react";
import type { CampaignListing } from "../../../shared/campaigns";
import { Icon } from "../../ui/kit";
type Listing = Pick<
	CampaignListing,
	| "pool"
	| "budget"
	| "rate"
	| "spent"
	| "brand"
	| "verified"
	| "title"
	| "about"
	| "left"
	| "platforms"
>;
export const money = (n: number) => {
	if (n >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
	if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "")}K`;
	return `$${Math.round(n)}`;
};
export const payText = (row: Listing) =>
	row.pool
		? `${money(row.budget)} prize pool`
		: `$${row.rate.toFixed(2).replace(/\.00$/, "")} per 1K views`;

export const CampaignTile = ({
	row,
	image,
	logo,
	children,
}: {
	row: Listing;
	image: ReactNode;
	logo?: ReactNode;
	children: ReactNode;
}) => {
	const spentPercent = Math.max(
		2,
		Math.min(100, row.budget ? (row.spent / row.budget) * 100 : 0),
	);
	return (
		<article className="flex flex-col overflow-hidden rounded-2xl border border-line bg-muted">
			<div className="relative aspect-[16/8] overflow-hidden">
				{image}
				<span className="absolute top-2 left-2 rounded-md bg-fg px-2 py-0.5 text-[11px] font-semibold text-ink">
					{payText(row)}
				</span>
			</div>
			<div className="flex flex-1 flex-col gap-2 p-3">
				<div className="flex items-center gap-1.5 text-xs text-dim">
					{logo}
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
				<div className="mt-auto flex gap-2 pt-1">{children}</div>
			</div>
		</article>
	);
};
