import { useState } from "react";
import { startTour } from "../screens/WhatsNew";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import type { ReactNode, ReactElement } from "react";
import { IS_MAC, MOD } from "./CommandPalette";
import { cn } from "cn";
import {
	act,
	navigate,
	setShell,
	startSetup,
	useRoute,
	useShell,
	useSnapshot,
	type Route,
} from "../lib/store";
import { api } from "../lib/api";
import { invalidateResources } from "../lib/resource";
import { Icon, IconButton, Spinner, type IconName } from "../ui/kit";
import { CreatorAvatar } from "./CreatorAvatar";
import {
	formatCount,
	liveOn,
	PLATFORM_NAMES,
	timeAgo,
	useCreators,
	useNotices,
	useUsage,
	type CreatorRow,
} from "./data";

const isOn = (route: Route, target: Route) =>
	route.view === target.view && (target.id === undefined || route.id === target.id);

const NavItem = ({
	target,
	icon,
	label,
	extra,
	disabled,
	title,
}: {
	target: Route;
	icon: ReactElement | IconName;
	label: string;
	extra?: ReactNode;
	disabled?: boolean;
	title?: string;
}) => {
	const route = useRoute();
	const on = isOn(route, target);
	const handleClick = () => navigate(target);
	return (
		<button
			type="button"
			onClick={handleClick}
			disabled={disabled}
			aria-current={on ? "page" : undefined}
			title={title ?? label}
			className={cn(
				"group/nav flex min-h-[34px] w-full flex-none cursor-default items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium text-text transition-colors hover:bg-muted disabled:opacity-45 disabled:hover:bg-transparent",
				"in-data-collapsed:justify-center in-data-collapsed:px-0",
				{ "bg-strong font-semibold": on },
			)}
		>
			{typeof icon === "string" ? <NavIcon name={icon} on={on} /> : icon}
			<span className="min-w-0 flex-1 truncate in-data-collapsed:hidden">{label}</span>
			{extra && <span className="in-data-collapsed:hidden">{extra}</span>}
		</button>
	);
};

const NavIcon = ({ name, on }: { name: IconName; on: boolean }) => (
	<Icon
		name={on && `${name}_f` in iconsFilled ? (`${name}_f` as IconName) : name}
		className={cn("size-[17px]", { "text-dim": !on, "text-text": on })}
	/>
);
const iconsFilled = { home_f: 1, film_f: 1, cog_f: 1 };

const Count = ({ children, title }: { children: ReactNode; title?: string }) => (
	<span
		title={title}
		className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
	>
		{children}
	</span>
);

const Tag = ({ children, rec }: { children: ReactNode; rec?: boolean }) => (
	<span
		className={cn(
			"inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase",
			{ "bg-fg text-ink": rec, "border border-line-2 text-text": !rec },
		)}
	>
		<span
			className={cn("size-1.5 animate-pulse-dot rounded-full", {
				"bg-ink": rec,
				"bg-fg": !rec,
			})}
		/>
		{children}
	</span>
);

const StreamerItem = ({ creator }: { creator: CreatorRow }) => {
	const live = liveOn(creator);
	const tag = creator.live_job ? (
		<Tag rec>Rec</Tag>
	) : live.length ? (
		<Tag>Live</Tag>
	) : null;
	return (
		<NavItem
			target={{ view: "creator", id: creator.id, tab: "clips" }}
			icon={<CreatorAvatar creator={creator} />}
			label={creator.name}
			title={
				creator.live_job
					? `${creator.name}, recording now`
					: live.length
						? `${creator.name}, live on ${live.map(([key]) => PLATFORM_NAMES[key]).join(" and ")}`
						: creator.name
			}
			extra={tag}
		/>
	);
};

const popClass =
	"z-50 w-[320px] gap-0 rounded-2xl border border-line bg-panel p-2 text-text shadow-2xl backdrop-blur-2xl outline-none";

const NOTICE_ICON: Record<string, IconName> = {
	live: "radio",
	clips: "scissors",
	post: "warn",
	fail: "warn",
};

const BellPopover = () => {
	const notices = useNotices();
	const [open, setOpen] = useState(false);
	const unread = notices.data?.unread ?? 0;
	const handleMarkRead = async () => {
		await api.maintenance({ type: "readNotices" });
		invalidateResources("snapshot:notices");
	};
	const handleOpenChange = (open: boolean) => {
		setOpen(open);
		if (open && unread) setTimeout(() => void handleMarkRead(), 1500);
	};
	const handleOpenNotice = (link: string) => {
		setOpen(false);
		const match = link.match(/creators\/([^/]+)/);
		if (match)
			navigate({ view: "creator", id: decodeURIComponent(match[1]!), tab: "clips" });
		else if (link.includes("videos") || link.includes("library"))
			navigate({ view: "library" });
	};
	return (
		<Popover open={open} onOpenChange={handleOpenChange}>
			<PopoverTrigger
				aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
				title="Notifications"
				className="relative grid size-9 flex-none place-items-center rounded-[10px] text-dim hover:bg-muted hover:text-text"
			>
				<Icon name="bell" />
				{unread > 0 && (
					<span className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-fg px-1 text-[10px] font-bold text-ink">
						{unread > 9 ? "9+" : unread}
					</span>
				)}
			</PopoverTrigger>
			<PopoverContent side="right" align="end" sideOffset={14} className={popClass}>
				<div className="flex items-center justify-between px-2 pt-1 pb-2">
					<PopoverTitle className="text-sm font-semibold">Notifications</PopoverTitle>
					{unread > 0 && (
						<button
							type="button"
							onClick={handleMarkRead}
							className="text-xs text-dim hover:text-text"
						>
							Mark all as read
						</button>
					)}
				</div>
				{notices.loading && !notices.data ? (
					<div className="grid place-items-center py-8">
						<Spinner />
					</div>
				) : notices.data?.items.length ? (
					<div className="grid max-h-[420px] gap-0.5 overflow-y-auto">
						{notices.data.items.map((notice) => (
							<button
								key={notice.id}
								type="button"
								onClick={() => handleOpenNotice(notice.link)}
								className={cn(
									"flex w-full gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-muted",
									{ "bg-muted": !notice.read },
								)}
							>
								<span className="grid size-8 flex-none place-items-center rounded-full bg-strong">
									<Icon name={NOTICE_ICON[notice.kind] ?? "bell"} className="size-4" />
								</span>
								<span className="grid min-w-0 gap-0.5">
									<b className="text-[13px] font-semibold">{notice.title}</b>
									{notice.body && <span className="text-xs text-dim">{notice.body}</span>}
									<small className="text-[11px] text-faint">{timeAgo(notice.t)}</small>
								</span>
							</button>
						))}
					</div>
				) : (
					<div className="grid justify-items-center gap-2 px-6 py-8 text-center text-[13px] text-dim">
						<Icon name="bell" className="size-6" />
						Nothing yet. Recordings and finished clips show up here.
					</div>
				)}
			</PopoverContent>
		</Popover>
	);
};

const MORE_ITEMS: { icon: IconName; label: string; kbd?: string; run: () => void }[] = [
	{ icon: "bolt", label: "AI", run: () => navigate({ view: "ai" }) },
	{ icon: "play", label: "Take the tour", run: startTour },
	{ icon: "check", label: "Run setup", run: startSetup },
	{ icon: "up", label: "What's new", run: () => navigate({ view: "updates" }) },
	{
		icon: "upright",
		label: "Check for updates",
		run: () => navigate({ view: "settings", tab: "updates" }),
	},
	{
		icon: "search",
		label: "Commands",
		kbd: `${MOD}P`,
		run: () => setShell({ palette: true }),
	},
];

const MoreMenu = () => {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				title="More"
				className="flex min-h-11 min-w-0 flex-1 items-center justify-start gap-2.5 rounded-lg px-2.5 text-left hover:bg-muted in-data-collapsed:w-full in-data-collapsed:justify-center in-data-collapsed:px-0"
			>
				<Icon name="menu" className="size-[17px] text-dim" />
				<span className="grid min-w-0 leading-tight in-data-collapsed:hidden">
					<b className="text-sm font-semibold">More</b>
					<span className="truncate text-xs text-dim">AI, setup, updates</span>
				</span>
			</PopoverTrigger>
			<PopoverContent
				side="right"
				align="end"
				sideOffset={14}
				className={cn(popClass, "w-60")}
				onClick={() => setOpen(false)}
			>
				<PopoverTitle className="sr-only">More</PopoverTitle>
				{MORE_ITEMS.map((item) => (
					<button
						key={item.label}
						type="button"
						className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-muted disabled:opacity-45 [&_svg]:size-4 [&_svg]:text-dim"
						onClick={item.run}
					>
						<Icon name={item.icon} />
						{item.label}
						{item.kbd && <kbd className="ml-auto text-xs text-faint">{item.kbd}</kbd>}
					</button>
				))}
			</PopoverContent>
		</Popover>
	);
};

const AiCard = () => {
	const usage = useUsage();
	const route = useRoute();
	const ready = usage.data?.ready ?? false;
	return (
		<button
			type="button"
			onClick={() => navigate({ view: "ai" })}
			title={
				ready
					? `AI: ${usage.data?.provider}, ${usage.data?.today_calls ?? 0} calls today`
					: "The AI is not set up"
			}
			className={cn(
				"mt-1.5 flex w-full items-center gap-2.5 rounded-xl border border-line bg-muted px-2.5 py-2 text-left hover:bg-strong in-data-collapsed:justify-center in-data-collapsed:px-0",
				{ "bg-strong": route.view === "ai" },
			)}
		>
			<span className="grid size-8 flex-none place-items-center rounded-lg bg-strong">
				<Icon name="bolt" className="size-4" />
			</span>
			<span className="grid min-w-0 flex-1 leading-tight in-data-collapsed:hidden">
				<small className="text-[11px] text-dim">AI</small>
				<b className="truncate text-[13px] font-semibold">
					{usage.data ? (ready ? usage.data.provider : "Not set up") : "Checking"}
				</b>
			</span>
			{ready && (
				<span className="text-[11px] whitespace-nowrap text-dim in-data-collapsed:hidden">
					{formatCount(usage.data?.today_calls)} today
				</span>
			)}
		</button>
	);
};

export const Sidebar = () => {
	const data = useSnapshot();
	const creators = useCreators();
	const shell = useShell();
	const collapsed = shell.collapsed ?? Boolean(data?.settings.sidebarCollapsed);
	let jobCount = 0;
	let making = 0;
	let recording = 0;
	for (const job of data?.jobs ?? []) {
		if (job.kind === "render" || job.kind === "cleanup") continue;
		jobCount++;
		if (job.state === "queued" || job.state === "running") {
			if (job.kind === "live") recording++;
			else making++;
		}
	}
	const working = making + recording;
	const rows = [...(creators.data ?? [])].sort(
		(a, b) =>
			Number(Boolean(b.live_job)) - Number(Boolean(a.live_job)) ||
			liveOn(b).length - liveOn(a).length,
	);
	const handleToggle = () => toggleSidebar(collapsed);
	return (
		<aside
			aria-label="Sidebar"
			data-collapsed={collapsed ? "" : undefined}
			className={cn(
				"relative flex h-full min-w-0 flex-col pr-2 pb-3 pl-2.5 transition-[width] duration-200",
				// macOS keeps the top clear for its traffic lights; elsewhere the logo row sits in the title bar.
				{
					"pt-[52px]": IS_MAC,
					"pt-1": !IS_MAC,
					"w-[240px]": !collapsed,
					"w-[68px]": collapsed,
				},
			)}
		>
			<div className="flex items-center justify-between gap-2 px-1.5 pb-5 in-data-collapsed:flex-col in-data-collapsed:px-0">
				<strong className="flex items-center gap-2 text-[22px] font-bold tracking-tight in-data-collapsed:hidden">
					<Icon name="scissors" className="size-6" />
					Cutsy
				</strong>
				<IconButton
					id="sidebar-toggle"
					icon="sidebar"
					label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
					onClick={handleToggle}
					// Sits under the title bar's drag strip on Windows and Linux.
					className="electrobun-webkit-app-region-no-drag relative z-40"
				/>
			</div>
			<nav
				aria-label="Main"
				className="flex min-h-0 flex-1 [scrollbar-width:none] flex-col gap-0.5 overflow-y-auto"
			>
				<NavItem target={{ view: "home" }} icon="home" label="Home" />
				<NavItem
					target={{ view: "library" }}
					icon="film"
					label="All videos"
					extra={
						working ? (
							<span
								className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-dim"
								title={[
									making && `${making} video${making > 1 ? "s" : ""} being made`,
									recording && `${recording} stream${recording > 1 ? "s" : ""} recording`,
								]
									.filter(Boolean)
									.join(", ")}
							>
								<span className="size-1.5 animate-pulse-dot rounded-full bg-fg" />
								{working} working
							</span>
						) : jobCount ? (
							<Count>{jobCount}</Count>
						) : null
					}
				/>
				<NavItem
					target={{ view: "discover" }}
					icon="radio"
					label="Streamers"
					extra={rows.length ? <Count title="Your streamers">{rows.length}</Count> : null}
				/>
				<NavItem target={{ view: "campaigns" }} icon="money" label="Campaigns" />
				<h4 className="px-2.5 pt-3.5 pb-1 text-xs font-medium text-dim in-data-collapsed:hidden">
					Your streamers
				</h4>
				{rows.map((creator) => (
					<StreamerItem key={creator.id} creator={creator} />
				))}
				<button
					type="button"
					title="New streamer"
					onClick={() => setShell({ newStreamer: true })}
					className="flex min-h-[34px] w-full flex-none items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium hover:bg-muted in-data-collapsed:justify-center in-data-collapsed:px-0"
				>
					<Icon name="plusc" className="size-[17px] text-dim" />
					<span className="in-data-collapsed:hidden">New streamer</span>
				</button>
			</nav>
			<div className="flex flex-col gap-0.5 border-t border-line pt-3">
				<NavItem target={{ view: "styles" }} icon="sliders" label="Styles" />
				<NavItem
					target={{ view: "settings" }}
					icon="cog"
					label="Settings"
					title={`Settings (${MOD},)`}
				/>
				<AiCard />
				<div className="mt-2 flex items-center gap-1 border-t border-line pt-2 in-data-collapsed:flex-col">
					<MoreMenu />
					<BellPopover />
				</div>
			</div>
		</aside>
	);
};

export const toggleSidebar = (collapsed: boolean) => {
	setShell({ collapsed: !collapsed });
	document.getElementById("sidebar-toggle")?.focus();
	void act({ type: "saveSettings", settings: { sidebarCollapsed: !collapsed } });
};

export const statusText = (creator: CreatorRow) => {
	if (creator.live_job) return "Recording";
	const live = liveOn(creator);
	if (live.length) {
		const [key, profile] = live[0]!;
		return `Live on ${PLATFORM_NAMES[key]}${profile.viewers ? ` · ${formatCount(profile.viewers)} watching` : ""}`;
	}
	if (!Object.keys(creator.channels ?? {}).length) return "No channel yet";
	return `Offline${creator.auto_watch ? " · records when live" : ""}`;
};
