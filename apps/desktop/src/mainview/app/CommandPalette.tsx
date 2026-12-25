import { startTour } from "../screens/Tour";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@ui-sdk/react/command";
import { useCallback, useSyncExternalStore } from "react";
import {
	getShell,
	getSnapshot,
	navigate,
	setShell,
	startSetup,
	useShell,
	type View,
} from "../lib/store";
import { DOCS_URL, WHATS_NEW_URL } from "../../shared/release";
import { toggleSidebar } from "./Sidebar";

/* Opens a page in the default browser, the same way a target="_blank" link does. */
const openExternal = (url: string) => window.open(url, "_blank", "noreferrer");

export type ShellCommand = {
	id: string;
	label: string;
	shortcut: string;
	run: () => void;
};

export const IS_MAC =
	typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);
export const MOD = IS_MAC ? "⌘" : "Ctrl+";

const currentCollapsed = () =>
	getShell().collapsed ?? Boolean(getSnapshot()?.settings.sidebarCollapsed);

const navCommands: readonly (readonly [View, string, string])[] = [
	["home", "Open Home", `${MOD}1`],
	["library", "Open All videos", `${MOD}2`],
	["discover", "Open Streamers", `${MOD}3`],
	["campaigns", "Open Campaigns", `${MOD}4`],
	["styles", "Open Styles", `${MOD}5`],
	["ai", "Open AI", `${MOD}6`],
	["settings", "Open Settings", `${MOD},`],
];

export const commands: ShellCommand[] = [
	...navCommands.map(([view, label, shortcut]) => ({
		id: view,
		label,
		shortcut,
		run: () => navigate({ view }),
	})),
	{
		id: "import",
		label: "Add a video",
		shortcut: `${MOD}I`,
		run: () => {
			navigate({ view: "home" });
			requestAnimationFrame(() =>
				document.querySelector<HTMLInputElement>("[data-composer-link]")?.focus(),
			);
		},
	},
	{
		id: "newStreamer",
		label: "New streamer",
		shortcut: `${MOD}N`,
		run: () => setShell({ newStreamer: true }),
	},
	{
		id: "sidebar",
		label: "Toggle sidebar",
		shortcut: `${MOD}B`,
		run: () => toggleSidebar(currentCollapsed()),
	},
	{
		id: "commands",
		label: "Open command palette",
		shortcut: `${MOD}P`,
		run: () => setShell({ palette: !getShell().palette }),
	},
	{ id: "tour", label: "Take the tour", shortcut: "", run: startTour },
	{
		id: "whatsNew",
		label: "What's new",
		shortcut: "",
		run: () => openExternal(WHATS_NEW_URL),
	},
	{ id: "docs", label: "Open docs", shortcut: "", run: () => openExternal(DOCS_URL) },
	{ id: "setup", label: "Run setup again", shortcut: "", run: startSetup },
	{
		id: "reportBug",
		label: "Report a bug",
		shortcut: "",
		run: () => {
			navigate({ view: "settings", tab: "updates" });
			requestAnimationFrame(() => document.getElementById("bug-title")?.focus());
		},
	},
];

const bindings: Record<string, string> = {
	b: "sidebar",
	"\\": "sidebar",
	p: "commands",
	"shift+p": "commands",
	",": "settings",
	i: "import",
	n: "newStreamer",
	"1": "home",
	"2": "library",
	"3": "discover",
	"4": "campaigns",
	"5": "styles",
	"6": "ai",
};

/* The keys that run a command, written for ui-sdk: "mod+b". */
export const shortcutOf = (id: string) => {
	const key = Object.keys(bindings).find((key) => bindings[key] === id);
	return key && `mod+${key}`;
};

export const runCommand = (id: string) =>
	commands.find((command) => command.id === id)?.run();

/* Global keyboard chords and native menu commands, subscribed once without effects. */
export const useShellShortcuts = () => {
	const subscribe = useCallback(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.repeat || !(event.metaKey || event.ctrlKey))
				return;
			const id = bindings[(event.shiftKey ? "shift+" : "") + event.key.toLowerCase()];
			if (!id) return;
			event.preventDefault();
			runCommand(id);
		};
		const handleShell = (event: Event) =>
			runCommand((event as CustomEvent<string>).detail);
		window.addEventListener("keydown", handleKeyDown);
		window.addEventListener("cutsy-shell", handleShell);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			window.removeEventListener("cutsy-shell", handleShell);
		};
	}, []);
	useSyncExternalStore(
		subscribe,
		() => null,
		() => null,
	);
};

export const CommandPalette = () => {
	const { palette } = useShell();
	const handleOpenChange = (open: boolean) => setShell({ palette: open });
	const handleAction = (value: string) => {
		setShell({ palette: false });
		runCommand(value);
	};
	return (
		<Dialog open={palette} onOpenChange={handleOpenChange}>
			<DialogBackdrop className="fixed inset-0 z-40 bg-scrim" />
			<DialogContent
				initialFocus="#cutsy-command-search"
				className="glass fixed top-[18vh] left-1/2 z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-transparent text-text shadow-2xl outline-none"
			>
				<DialogTitle className="sr-only">Search Cutsy</DialogTitle>
				<Command className="w-full max-w-none" onAction={handleAction}>
					<CommandInput
						id="cutsy-command-search"
						aria-label="Search Cutsy commands"
						placeholder="Search pages and actions"
						className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] outline-none placeholder:text-faint"
					/>
					<CommandEmpty className="text-center text-sm text-dim data-empty:px-4 data-empty:py-6">
						No matching commands.
					</CommandEmpty>
					<CommandList className="max-h-[360px] w-full max-w-none overflow-y-auto p-1.5">
						{commands.map((command) => (
							<CommandItem
								key={command.id}
								value={command.id}
								className="flex h-10 items-center justify-between rounded-lg px-3 text-sm data-highlighted:bg-muted"
							>
								<span>{command.label}</span>
								<kbd className="font-sans text-xs text-faint">{command.shortcut}</kbd>
							</CommandItem>
						))}
					</CommandList>
				</Command>
			</DialogContent>
		</Dialog>
	);
};
