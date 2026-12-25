import { useState, type CSSProperties } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import { cn } from "cn";
import { DOCS_URL, REPO, WHATS_NEW_URL } from "../../shared/release";
import { startTour } from "../screens/Tour";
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
import { Icon, type IconName } from "../ui/kit";
import { Activity } from "./Activity";
import { IS_MAC } from "./CommandPalette";
import { Hint } from "./Hint";
import { BellPopover, popClass } from "./Notifications";
import { SidebarNotice } from "./SidebarNotice";
import { SidebarResizer, useSidebarWidth } from "./SidebarResizer";
import { UpdateButton } from "./UpdateButton";
import { useCreators } from "./data";

const NAV: [View, IconName, string][] = [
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
	icon: IconName;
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
				<Icon name={icon} className="size-4" />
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

/* An item runs an action in Cutsy, or opens `href` in the browser with a ↗ after it. */
type MenuItem = { icon: IconName; label: string } & (
	| { run: () => void; href?: never }
	| { href: string; run?: never }
);
/* Groups without a title sit under a plain divider. */
const MENU: { title?: string; items: MenuItem[] }[] = [
	{
		title: "Get started",
		items: [
			{ icon: "play", label: "Take the tour", run: startTour },
			{ icon: "check", label: "Run setup", run: startSetup },
		],
	},
	{
		title: "Updates",
		items: [
			{ icon: "stars", label: "What's new", href: WHATS_NEW_URL },
			{
				icon: "refresh",
				label: "Check for updates",
				run: () => navigate({ view: "settings", tab: "updates" }),
			},
		],
	},
	{
		items: [
			{ icon: "docs", label: "Docs", href: DOCS_URL },
			{ icon: "github", label: "Cutsy on GitHub", href: REPO },
		],
	},
];
const footButtonBase =
	"relative grid h-8 flex-none place-items-center rounded-lg p-0 opacity-85 hover:opacity-100";
const footButton = `${footButtonBase} w-8`;
const menuItemClass =
	"flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-muted [&_svg]:size-4 [&_svg]:text-dim";

/* Everything without its own page link. */
const AppMenu = () => {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Hint label="Menu" side="top">
				<PopoverTrigger data-tour="menu" className={footButton}>
					<Icon name="menu" className="size-[19px]" />
				</PopoverTrigger>
			</Hint>
			<PopoverContent
				side="top"
				align="start"
				sideOffset={8}
				className={cn(popClass, "w-60")}
				onClick={() => setOpen(false)}
			>
				<PopoverTitle className="sr-only">Menu</PopoverTitle>
				{MENU.map(({ title, items }, index) => (
					<section
						key={title ?? index}
						aria-labelledby={title && `menu-${title}`}
						className="grid border-line not-first-of-type:mt-1 not-first-of-type:border-t not-first-of-type:pt-1"
					>
						{title && (
							<span
								id={`menu-${title}`}
								className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-faint"
							>
								{title}
							</span>
						)}
						{items.map((item) =>
							item.href ? (
								<a
									key={item.label}
									href={item.href}
									target="_blank"
									rel="noreferrer"
									className={menuItemClass}
								>
									<Icon name={item.icon} />
									{item.label}
									<Icon name="upright" className="ml-auto" />
								</a>
							) : (
								<button
									key={item.label}
									type="button"
									className={menuItemClass}
									onClick={item.run}
								>
									<Icon name={item.icon} />
									{item.label}
								</button>
							),
						)}
					</section>
				))}
			</PopoverContent>
		</Popover>
	);
};

/* Solar draws these at different optical sizes (the bolt is narrow and light, the gear fills
   its box), so each gets its own size to look even beside the menu, update and bell icons. */
const FOOT_ICON_SIZE = { settings: "size-5", ai: "size-[22px]" } as const;

/* A footer button that opens a page and stays lit while that page is open. */
const FootLink = ({ view, label }: { view: "settings" | "ai"; label: string }) => {
	const on = useRoute().view === view;
	const handleClick = () => navigate({ view });
	return (
		<Hint label={label} command={view} side="top">
			<button
				type="button"
				data-tour={view}
				onClick={handleClick}
				aria-current={on ? "page" : undefined}
				className={cn(footButton, { "bg-strong opacity-100": on })}
			>
				<Icon name={view} className={FOOT_ICON_SIZE[view]} />
			</button>
		</Hint>
	);
};

const Logo = ({ className }: { className?: string }) => (
	<strong
		className={cn(
			"mr-1.5 flex items-center gap-2 text-sm font-bold tracking-tight",
			className,
		)}
	>
		{/* The mark from icons/stable.svg, without its background. */}
		<svg viewBox="242 208 580 580" aria-hidden="true" className="size-4 fill-current">
			<path d="M566 251.4 L479.53 269.73 A262 262 0 0 0 534 788 H782 V670 H534 A144 144 0 0 1 504.06 385.15 Z M622.34 239.37 L710.37 220.66 648.83 354.38 560.8 373.09 Z M767.1 208.6 L791.63 324.02 705.57 342.31 Z" />
		</svg>
		<span className="in-data-collapsed:hidden">Cutsy</span>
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
			{/* macOS draws its traffic lights on the left, so the logo sits above search there. The lights
			    are wider than the collapsed sidebar, so on a Mac this row keeps its full width
			    and the page starts below it. */}
			<div
				className={cn("flex h-9 flex-none items-center pr-1.5", {
					"w-(--sidebar-width) pl-[66px]": IS_MAC,
					"pl-3 in-data-collapsed:justify-center in-data-collapsed:px-0": !IS_MAC,
				})}
			>
				{!IS_MAC && <Logo className="in-data-collapsed:hidden" />}
				<Hint label={toggleLabel} command="sidebar" side="bottom">
					<button
						id="sidebar-toggle"
						type="button"
						onClick={handleToggle}
						className={topButton}
					>
						{/* Solar draws the panel on the right. */}
						<Icon name="sidebar" className="size-4 -scale-x-100" />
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
			{/* Lines up with the search icon below it; collapsed, only the mark stays. */}
			{IS_MAC && (
				<Logo className="mr-0 px-3.5 pt-1 pb-2.5 in-data-collapsed:justify-center in-data-collapsed:px-0" />
			)}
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
						<AppMenu />
						<FootLink view="settings" label="Settings" />
						<FootLink view="ai" label="AI" />
					</div>
					<Activity />
					{/* The update button is narrower so its larger icon sits close to the bell. */}
					<div className="flex items-center in-data-collapsed:flex-col-reverse">
						<UpdateButton className={`${footButtonBase} w-7`} />
						<BellPopover className={footButton} />
					</div>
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
