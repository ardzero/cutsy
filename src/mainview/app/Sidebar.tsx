import { useState } from "react";
import { startTour } from "../screens/WhatsNew";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import type { ReactNode } from "react";
import { cx } from "../lib/cx";
import {
	act,
	navigate,
	setShell,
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
	icon: ReactNode;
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
			className={cx(
				"group/nav flex min-h-[34px] w-full flex-none cursor-default items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium text-text transition-colors hover:bg-muted disabled:opacity-45 disabled:hover:bg-transparent",
				"in-data-collapsed:justify-center in-data-collapsed:px-0",
				{ "bg-strong font-semibold": on },
			)}
		>
			{icon}
			<span className="min-w-0 flex-1 truncate in-data-collapsed:hidden">{label}</span>
			{extra && <span className="in-data-collapsed:hidden">{extra}</span>}
		</button>
	);
};

const NavIcon = ({ name, on }: { name: IconName; on: boolean }) => (
	<Icon
		name={on && `${name}_f` in iconsFilled ? (`${name}_f` as IconName) : name}
		className={cx("size-[17px]", { "text-dim": !on, "text-text": on })}
	/>
);
const iconsFilled = { home_f: 1, film_f: 1, cog_f: 1, cal_f: 1 };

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
		className={cx(
			"inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase",
			{ "bg-fg text-ink": rec, "border border-line-2 text-text": !rec },
		)}
	>
		<span
			className={cx("size-1.5 animate-pulse-dot rounded-full", {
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
	"z-50 w-[320px] rounded-2xl border border-line bg-panel p-2 text-text shadow-2xl backdrop-blur-2xl transition-[opacity,translate] duration-150 data-ending-style:translate-y-1 data-ending-style:opacity-0 data-starting-style:translate-y-1 data-starting-style:opacity-0";

const NOTICE_ICON: Record<string, IconName> = {
	live: "radio",
	clips: "scissors",
	post: "warn",
	fail: "warn",
};

const BellPopover = () => {
	const notices = useNotices();
	const unread = notices.data?.unread ?? 0;
	const handleOpenChange = (open: boolean) => {
		if (open && unread)
			setTimeout(async () => {
				await api.maintenance({ type: "readNotices" });
				invalidateResources("snapshot:notices");
			}, 1500);
	};
	const handleMarkRead = async () => {
		await api.maintenance({ type: "readNotices" });
		invalidateResources("snapshot:notices");
	};
	const handleOpenNotice = (link: string) => {
		const match = link.match(/creators\/([^/]+)/);
		if (match)
			navigate({ view: "creator", id: decodeURIComponent(match[1]!), tab: "clips" });
		else if (link.includes("videos") || link.includes("library"))
			navigate({ view: "library" });
	};
	return (
		<Popover onOpenChange={handleOpenChange}>
			<PopoverTrigger
				aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
				title="Notifications"
				className="relative grid size-9 flex-none place-items-center rounded-[10px] text-dim hover:bg-muted hover:text-text in-data-collapsed:hidden"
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
								className={cx(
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

const MoreMenu = () => {
	const [open, setOpen] = useState(false);
	const itemClass =
		"flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-muted disabled:opacity-45 [&_svg]:size-4 [&_svg]:text-dim";
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				title="More"
				className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-muted in-data-collapsed:justify-center in-data-collapsed:px-0"
			>
				<Icon name="menu" className="size-[17px] text-dim" />
				<span className="grid min-w-0 leading-tight in-data-collapsed:hidden">
					<b className="text-sm font-semibold">More</b>
					<span className="truncate text-xs text-dim">AI, tour, updates</span>
				</span>
			</PopoverTrigger>
			<PopoverContent
				side="right"
				align="end"
				sideOffset={14}
				className={cx(popClass, "w-60")}
				onClick={() => setOpen(false)}
			>
				<PopoverTitle className="sr-only">More</PopoverTitle>
				<button
					type="button"
					className={itemClass}
					onClick={() => navigate({ view: "ai" })}
				>
					<Icon name="bolt" />
					AI
				</button>
				<button type="button" className={itemClass} onClick={startTour}>
					<Icon name="play" />
					Take the tour
				</button>
				<button
					type="button"
					className={itemClass}
					onClick={() => navigate({ view: "updates" })}
				>
					<Icon name="up" />
					What's new
				</button>
				<button
					type="button"
					className={itemClass}
					onClick={() => navigate({ view: "settings", tab: "updates" })}
				>
					<Icon name="upright" />
					Check for updates
				</button>
				<button
					type="button"
					className={itemClass}
					onClick={() => setShell({ palette: true })}
				>
					<Icon name="search" />
					Commands
					<kbd className="ml-auto text-xs text-faint">⌘P</kbd>
				</button>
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
			className={cx(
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
	const route = useRoute();
	const shell = useShell();
	const collapsed = shell.collapsed ?? Boolean(data?.settings.sidebarCollapsed);
	const jobs =
		data?.jobs.filter((job) => job.kind !== "render" && job.kind !== "cleanup") ?? [];
	const making = jobs.filter(
		(job) => ["queued", "running"].includes(job.state) && job.kind !== "live",
	).length;
	const recording = jobs.filter(
		(job) => job.kind === "live" && ["queued", "running"].includes(job.state),
	).length;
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
			className={cx(
				"relative flex h-full min-w-0 flex-col pt-[52px] pr-2 pb-3 pl-2.5 transition-[width] duration-200",
				{ "w-[240px]": !collapsed, "w-[68px]": collapsed },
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
				/>
			</div>
			<nav
				aria-label="Main"
				className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]"
			>
				<NavItem
					target={{ view: "home" }}
					icon={<NavIcon name="home" on={route.view === "home"} />}
					label="Home"
				/>
				<NavItem
					target={{ view: "library" }}
					icon={<NavIcon name="film" on={route.view === "library"} />}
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
						) : jobs.length ? (
							<Count>{jobs.length}</Count>
						) : null
					}
				/>
				<NavItem
					target={{ view: "discover" }}
					icon={<NavIcon name="radio" on={route.view === "discover"} />}
					label="Streamers"
					extra={rows.length ? <Count title="Your streamers">{rows.length}</Count> : null}
				/>
				<NavItem
					target={{ view: "campaigns" }}
					icon={<NavIcon name="money" on={route.view === "campaigns"} />}
					label="Campaigns"
				/>
				<NavItem
					target={{ view: "schedule" }}
					icon={<NavIcon name="cal" on={route.view === "schedule"} />}
					label="Schedule"
				/>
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
				<NavItem
					target={{ view: "styles" }}
					icon={<NavIcon name="sliders" on={route.view === "styles"} />}
					label="Styles"
				/>
				<NavItem
					target={{ view: "settings" }}
					icon={<NavIcon name="cog" on={route.view === "settings"} />}
					label="Settings"
					title="Settings (⌘,)"
				/>
				<AiCard />
				<div className="mt-2 flex items-center gap-1 border-t border-line pt-2">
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
