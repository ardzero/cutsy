import { type ReactNode } from "react";
import { cn } from "cn";
import { navigate, useRoute, useSnapshot, type Route } from "../lib/store";
import { Icon, type IconName } from "../ui/kit";
import { useCreators } from "./data";

const TITLES: Record<Route["view"], string> = {
	home: "Home",
	library: "All videos",
	discover: "Streamers",
	campaigns: "Campaigns",
	styles: "Styles",
	settings: "Settings",
	ai: "AI",
	creator: "Streamer",
	updates: "What's new",
};

const useRouteCreator = () => {
	const route = useRoute();
	const rows = useCreators().data ?? [];
	return route.view === "creator" ? rows.find((row) => row.id === route.id) : undefined;
};

/* Names the page for screen readers. The sidebar shows it to everyone else. */
export const PageHeading = () => {
	const { view } = useRoute();
	const creator = useRouteCreator();
	return <h1 className="sr-only">{creator?.name ?? TITLES[view]}</h1>;
};

type Tab = { key: string; label: string; icon: IconName; count?: number };

const TabBar = ({
	tabs,
	active,
	onSelect,
	label,
}: {
	tabs: Tab[];
	active: string;
	onSelect: (key: string) => void;
	label: string;
}) => (
	<div
		role="tablist"
		aria-label={label}
		className="flex items-stretch gap-1 self-stretch"
	>
		{tabs.map((tab) => (
			<button
				key={tab.key}
				type="button"
				role="tab"
				aria-selected={active === tab.key}
				onClick={() => onSelect(tab.key)}
				className={cn(
					"relative inline-flex items-center gap-1.5 px-3 text-[13px] font-medium text-dim transition-colors hover:text-text",
					"after:absolute after:inset-x-2 after:top-0 after:h-0.5 after:rounded-b-full after:bg-transparent",
					{ "text-text after:bg-fg": active === tab.key },
				)}
			>
				<Icon name={tab.icon} className="size-4" />
				{tab.label}
				{tab.count ? (
					<span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold">
						{tab.count > 99 ? "99+" : tab.count}
					</span>
				) : null}
			</button>
		))}
	</div>
);

/* The sections of a streamer, Streamers or Campaigns page, kept in view while it scrolls. */
export const PageTabs = () => {
	const route = useRoute();
	const data = useSnapshot();
	const streamers = useCreators().data?.length;
	const creator = useRouteCreator();
	let tabs: ReactNode = null;
	if (creator) {
		const jobCount =
			data?.jobs.filter(
				(job) => job.options.creatorId === creator.id && job.kind !== "render",
			).length ?? 0;
		tabs = (
			<TabBar
				label={`${creator.name} sections`}
				active={route.tab ?? "clips"}
				onSelect={(tab) => navigate({ view: "creator", id: creator.id, tab })}
				tabs={[
					{ key: "clips", label: "Clips", icon: "scissors", count: jobCount },
					{ key: "setup", label: "Setup", icon: "cog" },
					{
						key: "campaign",
						label: "Campaign",
						icon: "money",
						count: creator.campaign_keys?.length ?? 0,
					},
				]}
			/>
		);
	} else if (route.view === "discover" || route.view === "campaigns") {
		const isDiscover = route.view === "discover";
		tabs = (
			<TabBar
				label={isDiscover ? "Streamers sections" : "Campaigns sections"}
				// A campaign's own page is opened by key and belongs to My campaigns.
				active={!route.tab || route.tab === "find" ? "find" : "mine"}
				onSelect={(tab) => navigate({ view: route.view, tab })}
				tabs={
					isDiscover
						? [
								{ key: "find", label: "Find streamers", icon: "search" },
								{ key: "mine", label: "My streamers", icon: "user", count: streamers },
							]
						: [
								{ key: "find", label: "Find campaigns", icon: "search" },
								{ key: "mine", label: "My campaigns", icon: "money" },
							]
				}
			/>
		);
	}
	if (!tabs) return null;
	return (
		// The side padding follows the centered Page column, so tabs line up with content.
		<div className="sticky top-0 z-20 flex h-12 px-[max(1rem,calc(50%-590px+1rem))]">
			{/* Chromium keeps the last scroll progress when a page is too short to scroll, so each page gets a fresh fill. */}
			<div
				key={`${route.view}:${route.id ?? ""}:${route.tab ?? ""}`}
				aria-hidden="true"
				className="topbar-fill"
			>
				<span />
				<span />
				<span />
				<span />
			</div>
			{tabs}
		</div>
	);
};
