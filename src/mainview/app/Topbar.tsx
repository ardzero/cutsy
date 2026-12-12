import type { ReactNode } from "react";
import { cx } from "../lib/cx";
import { navigate, useRoute, useSnapshot, type Route } from "../lib/store";
import { Button, Icon, type IconName } from "../ui/kit";
import { CreatorAvatar } from "./CreatorAvatar";
import { greeting, plural, useCreators, useUsage, type CreatorRow } from "./data";
import { statusText } from "./Sidebar";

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
				className={cx(
					"relative inline-flex items-center gap-1.5 px-3 text-[13px] font-medium text-dim transition-colors hover:text-text",
					"after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-transparent",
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

const AppsButton = () => (
	<Button
		size="sm"
		icon="plug"
		className="disabled:opacity-75!"
		disabled
		title="Posting to YouTube, TikTok and Instagram is not available in Cutsy yet"
	>
		Connect apps
	</Button>
);

const TITLES: Partial<Record<Route["view"], [string, string]>> = {
	library: ["All videos", "Every video and recording."],
	discover: ["Streamers", "Clipped live, 24/7."],
	campaigns: ["Campaigns", "Brands pay you per view."],
	schedule: ["Schedule", "When your clips go out."],
	styles: ["Styles", "How your clips look."],
	settings: ["Settings", "Your apps, speech models, storage and look."],
	ai: ["AI", "Your AI service and key, and what the AI has been used for."],
	updates: ["What's new", "The biggest changes, in one place."],
};

const CreatorTitle = ({ creator }: { creator: CreatorRow }) => (
	<div className="flex min-w-0 items-center gap-3">
		<CreatorAvatar creator={creator} className="size-[34px] text-sm" />
		<div className="min-w-0">
			<h1 className="truncate text-[15px] font-semibold tracking-tight">
				{creator.name}
			</h1>
			<p className="flex items-center gap-1.5 text-xs text-dim">
				<span
					className={cx("size-1.5 rounded-full", {
						"animate-pulse-dot bg-fg":
							statusText(creator) !== "No channel yet" &&
							!statusText(creator).startsWith("Offline"),
						"bg-faint": statusText(creator).startsWith("Offline"),
					})}
				/>
				{statusText(creator)}
			</p>
		</div>
	</div>
);

export const Topbar = () => {
	const route = useRoute();
	const data = useSnapshot();
	const creators = useCreators();
	const rows = creators.data ?? [];
	const creator =
		route.view === "creator" ? rows.find((row) => row.id === route.id) : undefined;
	const recording = rows.filter((row) => row.live_job).length;
	let titles: ReactNode;
	let tabs: ReactNode = null;
	if (creator) {
		const jobCount =
			data?.jobs.filter(
				(job) => job.options.creatorId === creator.id && job.kind !== "render",
			).length ?? 0;
		titles = <CreatorTitle creator={creator} />;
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
	} else {
		const [title, sub] =
			route.view === "home"
				? [
						"Home",
						`${greeting()}. ${plural(rows.length, "streamer")}${recording ? `, ${recording} recording now` : ""}.`,
					]
				: (TITLES[route.view] ?? ["", ""]);
		titles = (
			<div className="min-w-0">
				<h1 className="text-[15px] font-semibold tracking-tight">{title}</h1>
				<p className="truncate text-xs text-dim">{sub}</p>
			</div>
		);
		if (route.view === "discover")
			tabs = (
				<TabBar
					label="Streamers sections"
					active={route.tab === "mine" ? "mine" : "find"}
					onSelect={(tab) => navigate({ view: "discover", tab })}
					tabs={[
						{ key: "find", label: "Find streamers", icon: "search" },
						{ key: "mine", label: "My streamers", icon: "user", count: rows.length },
					]}
				/>
			);
		if (route.view === "campaigns")
			tabs = (
				<TabBar
					label="Campaigns sections"
					active={route.tab === "mine" ? "mine" : "find"}
					onSelect={(tab) => navigate({ view: "campaigns", tab })}
					tabs={[
						{ key: "find", label: "Find campaigns", icon: "search" },
						{ key: "mine", label: "My campaigns", icon: "money" },
					]}
				/>
			);
	}
	return (
		<header
			className={cx(
				"sticky top-0 z-20 flex min-h-[54px] flex-wrap items-center gap-x-6 gap-y-2 border-b px-7 py-2 backdrop-blur-xl",
				{ "border-line": Boolean(tabs), "border-transparent": !tabs },
			)}
		>
			<div className="min-w-0 flex-1 basis-56">{titles}</div>
			{tabs && <div className="flex self-stretch">{tabs}</div>}
			<div className="ml-auto flex items-center gap-2">
				<AppsButton />
				{(route.view === "home" || route.view === "library") && (
					<a
						href="https://github.com/ardzero/cutsy"
						target="_blank"
						rel="noreferrer"
						title="Cutsy on GitHub"
						className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-muted px-3 text-[13px] font-medium hover:bg-strong [&_svg]:size-4"
					>
						<Icon name="github" />
						GitHub
					</a>
				)}
			</div>
		</header>
	);
};

export const Banner = () => {
	const data = useSnapshot();
	const route = useRoute();
	const usage = useUsage();
	if (!data) return null;
	const bar = (icon: IconName, text: ReactNode, action?: ReactNode, role = "status") => (
		<div
			role={role}
			className="mx-7 mt-3 flex animate-rise items-center gap-3 rounded-xl border border-line bg-muted py-2.5 pr-2.5 pl-4 text-sm"
		>
			<Icon name={icon} className="size-[18px]" />
			<span className="min-w-0 flex-1">{text}</span>
			{action}
		</div>
	);
	if (data.tools.ffmpeg === false)
		return bar(
			"warn",
			<>
				<b>Cutsy can't make clips yet: its video tools are missing.</b> Open Settings,
				Storage to repair them.
			</>,
			<Button
				size="sm"
				variant="primary"
				onClick={() => navigate({ view: "settings", tab: "storage" })}
			>
				Open Storage
			</Button>,
			"alert",
		);
	if (data.storage.total > 0 && data.storage.free < 2e9 && route.view !== "settings")
		return bar(
			"warn",
			<>
				<b>The drive Cutsy saves to is almost full, so it can't take new videos.</b> Free
				up space on it, or move Cutsy's folder to a bigger drive.
			</>,
			<Button
				size="sm"
				variant="primary"
				onClick={() => navigate({ view: "settings", tab: "storage" })}
			>
				Open Storage
			</Button>,
			"alert",
		);
	if (usage.data?.ready && usage.data.problem && route.view !== "ai")
		return bar(
			"warn",
			<>
				<b>The AI isn't answering.</b> {usage.data.problem} Cutsy can't pick clips until
				this is fixed.
			</>,
			<Button size="sm" variant="primary" onClick={() => navigate({ view: "ai" })}>
				Open AI
			</Button>,
		);
	if (usage.data && !usage.data.ready && route.view !== "ai")
		return bar(
			"bolt",
			"Add your AI key. Cutsy can't make clips or record until you do.",
			<Button
				size="sm"
				variant="primary"
				icon="plus"
				onClick={() => navigate({ view: "ai" })}
			>
				Add AI key
			</Button>,
		);
	return null;
};
