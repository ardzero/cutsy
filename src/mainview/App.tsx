import { QueryClientProvider } from "@tanstack/react-query";
import { cn } from "cn";
import {
	act,
	startSnapshot,
	useOpenClip,
	useRoute,
	useShell,
	useSnapshot,
	useSnapshotError,
} from "./lib/store";
import { queryClient } from "./lib/resource";
import { Sidebar, useCollapsed } from "./app/Sidebar";
import { SwipeNavigation } from "./app/SwipeNavigation";
import { PageHeading, PageTabs } from "./app/PageTabs";
import { Toasts } from "./app/Toasts";
import { WindowControls, WindowStrip } from "./app/WindowControls";
import { CommandPalette, IS_MAC, useShellShortcuts } from "./app/CommandPalette";
import { useThemeSync } from "./app/theme";
import { AskHost } from "./ui/dialog";
import { DiscoveryDialogs } from "./screens/discover/parts";
import { NewStreamerDialog } from "./app/NewStreamer";
import { Empty } from "./ui/kit";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { ClipDialog } from "./screens/clip/ClipDialog";
import { Screen } from "./screens/Screen";
import Setup from "./screens/Setup";
import { Tour } from "./screens/Tour";

startSnapshot();

export const App = () => {
	const data = useSnapshot();
	const error = useSnapshotError();
	const route = useRoute();
	const openClipId = useOpenClip();
	const shell = useShell();
	// The collapsed sidebar is too thin for the traffic lights, so they get a row of their own.
	const lightsRow = useCollapsed() && IS_MAC;
	const setupOpen = !!data && (shell.setup ?? data.settings.setupDone !== true);
	const handleThemeRef = useThemeSync(data?.settings);
	useShellShortcuts();
	return (
		<QueryClientProvider client={queryClient}>
			<div
				ref={handleThemeRef}
				className="relative flex h-full bg-bg font-sans text-text antialiased"
			>
				{setupOpen ? (
					<>
						<div className="electrobun-webkit-app-region-drag absolute inset-x-0 top-0 z-30 h-9" />
						{!IS_MAC && <WindowControls />}
						<Setup data={data} />
					</>
				) : (
					<>
						<Sidebar />
						<div className="relative flex min-w-0 flex-1 flex-col">
							<PageHeading />
							{IS_MAC ? (
								<div
									className={cn(
										"electrobun-webkit-app-region-drag absolute inset-x-0 top-0",
										{
											"h-9": lightsRow,
											"h-1.5": !lightsRow,
										},
									)}
								/>
							) : (
								<WindowStrip />
							)}
							{/* The panel holds the background, so the page's scroll fade masks only content. */}
							<div
								className={cn(
									"relative mr-1.5 mb-1.5 min-h-0 flex-1 rounded-lg bg-surface",
									{
										"mt-9": lightsRow,
										"mt-1.5": !lightsRow,
										"transition-[margin] duration-200": IS_MAC,
										// Makes room for the window strip without moving the page.
										"transition-[clip-path] duration-150 [clip-path:inset(0_round_8px)] peer-data-shown:[clip-path:inset(26px_0_0_round_8px)]":
											!IS_MAC,
									},
								)}
							>
								<main
									id="main"
									className="scroll-fade-bottom relative h-full [scrollbar-gutter:stable] overflow-y-auto rounded-[inherit]"
								>
									<SwipeNavigation />
									<PageTabs />
									<ErrorBoundary key={`${route.view}:${route.id ?? ""}`}>
										{data ? (
											<Screen data={data} act={act} />
										) : error ? (
											<div className="p-8">
												<Empty icon="warn" title="Cutsy couldn't open your workspace">
													{error}
												</Empty>
											</div>
										) : null}
									</ErrorBoundary>
								</main>
							</div>
						</div>
					</>
				)}
				<CommandPalette />
				<AskHost />
				<DiscoveryDialogs />
				{openClipId && <ClipDialog />}
				<NewStreamerDialog />
				<Tour />
				<Toasts />
			</div>
		</QueryClientProvider>
	);
};

export default App;
