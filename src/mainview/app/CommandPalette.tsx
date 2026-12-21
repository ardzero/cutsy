import { startTour } from "../screens/WhatsNew";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@ui-sdk/react/command";
import { useCallback, useSyncExternalStore } from "react";
import { getShell, getSnapshot, navigate, setShell, useShell } from "../lib/store";
import { toggleSidebar } from "./Sidebar";

export type ShellCommand = {
	id: string;
	label: string;
	shortcut: string;
	run: () => void;
};

export const MOD =
	typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform)
		? "⌘"
		: "Ctrl+";

const currentCollapsed = () =>
	getShell().collapsed ?? Boolean(getSnapshot()?.settings.sidebarCollapsed);

export const commands: ShellCommand[] = [
	{
		id: "home",
		label: "Open Home",
		shortcut: `${MOD}1`,
		run: () => navigate({ view: "home" }),
	},
	{
		id: "library",
		label: "Open All videos",
		shortcut: `${MOD}2`,
		run: () => navigate({ view: "library" }),
	},
	{
		id: "discover",
		label: "Open Streamers",
		shortcut: `${MOD}3`,
		run: () => navigate({ view: "discover" }),
	},
	{
		id: "campaigns",
		label: "Open Campaigns",
		shortcut: `${MOD}4`,
		run: () => navigate({ view: "campaigns" }),
	},
	{
		id: "styles",
		label: "Open Styles",
		shortcut: `${MOD}5`,
		run: () => navigate({ view: "styles" }),
	},
	{
		id: "ai",
		label: "Open AI",
		shortcut: `${MOD}6`,
		run: () => navigate({ view: "ai" }),
	},
	{
		id: "settings",
		label: "Open Settings",
		shortcut: `${MOD},`,
		run: () => navigate({ view: "settings" }),
	},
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
	{
		id: "tour",
		label: "Take the tour",
		shortcut: "",
		run: startTour,
	},
	{
		id: "updates",
		label: "What's new",
		shortcut: "",
		run: () => navigate({ view: "updates" }),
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
				className="fixed top-[18vh] left-1/2 z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-panel text-text shadow-2xl backdrop-blur-2xl outline-none"
			>
				<DialogTitle className="sr-only">Search Cutsy</DialogTitle>
				<Command className="w-full max-w-none" onAction={handleAction}>
					<CommandInput
						id="cutsy-command-search"
						aria-label="Search Cutsy commands"
						placeholder="Search pages and actions"
						className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] outline-none placeholder:text-faint"
					/>
					<CommandEmpty className="px-4 py-6 text-center text-sm text-dim">
						No matching commands.
					</CommandEmpty>
					<CommandList className="max-h-[360px] w-full max-w-none overflow-y-auto p-1.5">
						{commands.map((command) => (
							<CommandItem
								key={command.id}
								value={command.id}
								className="flex h-10 cursor-default items-center justify-between rounded-lg px-3 text-sm data-highlighted:bg-muted"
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
