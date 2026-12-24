import { useState, type CSSProperties } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import { cn } from "cn";
import { REPO } from "../../shared/release";
import { startTour } from "../screens/WhatsNew";
import {
	act,
	navigate,
	setShell,
	startSetup,
	stepPage,
	useCanStep,
	useRoute,
	useShell,
	useSnapshot,
	type Step,
	type View,
} from "../lib/store";
import { DuoIcon, Icon, type DuoIconName, type IconName } from "../ui/kit";
import { Activity } from "./Activity";
import { IS_MAC, MOD } from "./CommandPalette";
import { Hint } from "./Hint";
import { BellPopover, popClass } from "./Notifications";
import { SidebarNotice } from "./SidebarNotice";
import { SidebarResizer, useSidebarWidth } from "./SidebarResizer";
import { useCreators } from "./data";

const NAV: [View, DuoIconName, string][] = [
	["home", "home", "Home"],
	["library", "videos", "All videos"],
	["discover", "streamers", "Streamers"],
	["campaigns", "campaigns", "Campaigns"],
	["styles", "styles", "Styles"],
];

// A streamer's own page belongs to Streamers.
const useNavIndex = () => {
	const { view } = useRoute();
	return NAV.findIndex(([item]) => item === (view === "creator" ? "discover" : view));
};

/* The highlight behind the open page. One element that glides, so it moves between rows. */
const NavHighlight = () => {
	const index = useNavIndex();
	if (index < 0) return null;
	return (
		<span
			aria-hidden="true"
			// Rows are 31px high with a 2px gap.
			style={{ translate: `0 ${index * 33}px` }}
			className="absolute inset-x-1.5 top-2 h-[31px] rounded-lg bg-strong transition-[translate,opacity] duration-400 ease-glide starting:opacity-0"
		/>
	);
};

const NavItem = ({
	view,
	icon,
	label,
	count,
}: {
	view: View;
	icon: DuoIconName;
	label: string;
	count?: number;
}) => {
	const on = NAV[useNavIndex()]?.[0] === view;
	const handleClick = () => navigate({ view });
	return (
		<Hint label={label} command={view}>
			<button
				type="button"
				data-tour={view}
				onClick={handleClick}
				aria-current={on ? "page" : undefined}
				className={cn(
					"relative flex h-[31px] w-full flex-none items-center gap-2.5 rounded-lg px-1.5 text-left text-[13px] font-medium transition-colors",
					"in-data-collapsed:justify-center in-data-collapsed:px-0",
					{ "text-text/85 hover:bg-muted hover:text-text": !on },
				)}
			>
				<DuoIcon name={icon} className="size-4" />
				<span className="min-w-0 flex-1 truncate in-data-collapsed:hidden">{label}</span>
				{count ? (
					<span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold in-data-collapsed:hidden">
						{count}
					</span>
				) : null}
			</button>
		</Hint>
	);
};

const MENU: { icon: IconName; label: string; kbd?: string; run: () => void }[] = [
	{
		icon: "cog",
		label: "Settings",
		kbd: `${MOD},`,
		run: () => navigate({ view: "settings" }),
	},
	{ icon: "play", label: "Take the tour", run: startTour },
	{ icon: "check", label: "Run setup", run: startSetup },
	{ icon: "up", label: "What's new", run: () => navigate({ view: "updates" }) },
	{
		icon: "upright",
		label: "Check for updates",
		run: () => navigate({ view: "settings", tab: "updates" }),
	},
];
const footButton =
	"relative grid size-7 flex-none place-items-center rounded-lg p-0 opacity-85 hover:opacity-100";
const menuItemClass =
	"flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-muted [&_svg]:size-4 [&_svg]:text-dim";

/* Settings and everything else without its own page link. */
const SettingsMenu = () => {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Hint label="Settings menu" side="top">
				<PopoverTrigger data-tour="menu" className={footButton}>
					<DuoIcon name="settings" className="size-4" />
				</PopoverTrigger>
			</Hint>
			<PopoverContent
				side="top"
				align="start"
				sideOffset={8}
				className={cn(popClass, "w-60")}
				onClick={() => setOpen(false)}
			>
				<PopoverTitle className="sr-only">Settings menu</PopoverTitle>
				{MENU.map((item) => (
					<button
						key={item.label}
						type="button"
						className={menuItemClass}
						onClick={item.run}
					>
						<Icon name={item.icon} />
						{item.label}
						{item.kbd && <kbd className="ml-auto text-xs text-faint">{item.kbd}</kbd>}
					</button>
				))}
				<a href={REPO} target="_blank" rel="noreferrer" className={menuItemClass}>
					<Icon name="github" />
					Cutsy on GitHub
				</a>
			</PopoverContent>
		</Popover>
	);
};

const AIButton = () => {
	const on = useRoute().view === "ai";
	const handleClick = () => navigate({ view: "ai" });
	return (
		<Hint label="AI" command="ai" side="top">
			<button
				type="button"
				data-tour="ai"
				onClick={handleClick}
				aria-current={on ? "page" : undefined}
				className={cn(footButton, { "bg-strong opacity-100": on })}
			>
				<DuoIcon name="ai" className="size-4" />
			</button>
		</Hint>
	);
};

const Logo = () => (
	<strong className="mr-1.5 flex items-center gap-2 text-sm font-bold tracking-tight in-data-collapsed:hidden">
		{/* The mark from icons/stable.svg, without its background. */}
		<svg viewBox="242 208 580 580" aria-hidden="true" className="size-4 fill-current">
			<path d="M566 251.4 L479.53 269.73 A262 262 0 0 0 534 788 H782 V670 H534 A144 144 0 0 1 504.06 385.15 Z M622.34 239.37 L710.37 220.66 648.83 354.38 560.8 373.09 Z M767.1 208.6 L791.63 324.02 705.57 342.31 Z" />
		</svg>
		Cutsy
	</strong>
);

// Sits above the window's drag strip.
const topButton =
	"electrobun-webkit-app-region-no-drag relative z-40 grid size-[26px] flex-none place-items-center rounded-md text-dim not-aria-disabled:hover:bg-muted not-aria-disabled:hover:text-text aria-disabled:opacity-35";

const StepButton = ({ step }: { step: Step }) => {
	const enabled = useCanStep(step);
	const label = step === -1 ? "Go back" : "Go forward";
	const handleClick = () => stepPage(step);
	return (
		<Hint label={label} side="bottom">
			<button
				type="button"
				aria-disabled={!enabled}
				onClick={handleClick}
				className={topButton}
			>
				<Icon name="arrowr" className={cn("size-4", { "rotate-180": step === -1 })} />
			</button>
		</Hint>
	);
};

const SearchButton = () => {
	const handleClick = () => setShell({ palette: true });
	return (
		<Hint label="Search" command="commands">
			<button
				type="button"
				onClick={handleClick}
				className="mx-1.5 flex h-[30px] flex-none items-center justify-start gap-2.5 rounded-[9px] bg-strong px-2 text-[13px] text-dim hover:bg-line-2 in-data-collapsed:justify-center in-data-collapsed:px-0"
			>
				<Icon name="search" className="size-3.5 flex-none" />
				<span className="in-data-collapsed:hidden">Search...</span>
			</button>
		</Hint>
	);
};

export const useCollapsed = () => {
	const saved = useSnapshot()?.settings.sidebarCollapsed;
	return useShell().collapsed ?? Boolean(saved);
};

export const Sidebar = () => {
	const streamers = useCreators().data?.length;
	const collapsed = useCollapsed();
	const width = useSidebarWidth();
	const handleToggle = () => toggleSidebar(collapsed);
	const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
	return (
		<aside
			aria-label="Sidebar"
			data-collapsed={collapsed ? "" : undefined}
			style={{ "--sidebar-width": `${width}px` } as CSSProperties}
			className={cn(
				"relative flex h-full flex-none flex-col transition-[width] duration-200 data-resizing:transition-none",
				{
					"w-(--sidebar-width)": !collapsed,
					"w-12": collapsed,
				},
			)}
		>
			<div className="electrobun-webkit-app-region-drag absolute inset-x-0 top-0 z-30 h-9" />
			{/* macOS draws its traffic lights on the left; elsewhere the logo goes there. The lights
			    are wider than the collapsed sidebar, so on a Mac this row keeps its full width
			    and the page starts below it. */}
			<div
				className={cn("flex h-9 flex-none items-center pr-1.5", {
					"w-(--sidebar-width) pl-[66px]": IS_MAC,
					"pl-3 in-data-collapsed:justify-center in-data-collapsed:px-0": !IS_MAC,
				})}
			>
				{!IS_MAC && <Logo />}
				<Hint label={toggleLabel} command="sidebar" side="bottom">
					<button
						id="sidebar-toggle"
						type="button"
						onClick={handleToggle}
						className={topButton}
					>
						{/* Solar draws the panel on the right. */}
						<DuoIcon name="sidebar" className="size-4 -scale-x-100" />
					</button>
				</Hint>
				<div
					className={cn("ml-auto flex", {
						"in-data-collapsed:ml-1": IS_MAC,
						"in-data-collapsed:hidden": !IS_MAC,
					})}
				>
					<StepButton step={-1} />
					<StepButton step={1} />
				</div>
			</div>
			<SearchButton />
			<nav
				aria-label="Main"
				className="relative grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto px-1.5 py-2"
			>
				<NavHighlight />
				{NAV.map(([view, icon, label]) => (
					<NavItem
						key={view}
						view={view}
						icon={icon}
						label={label}
						count={view === "discover" ? streamers : undefined}
					/>
				))}
			</nav>
			<div className="flex flex-none flex-col gap-1 px-1.5 pt-2 pb-3 in-data-collapsed:items-center">
				<SidebarNotice />
				<div className="flex items-center justify-between in-data-collapsed:flex-col-reverse">
					<div className="flex gap-0.5 in-data-collapsed:flex-col-reverse">
						<SettingsMenu />
						<AIButton />
					</div>
					<Activity />
					<BellPopover className={footButton} />
				</div>
			</div>
			<SidebarResizer width={width} />
		</aside>
	);
};

export const toggleSidebar = (collapsed: boolean) => {
	setShell({ collapsed: !collapsed });
	document.getElementById("sidebar-toggle")?.focus();
	void act({ type: "saveSettings", settings: { sidebarCollapsed: !collapsed } });
};
