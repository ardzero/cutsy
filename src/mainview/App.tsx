import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense, lazy } from "react";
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
import { Sidebar } from "./app/Sidebar";
import { Banner, Topbar } from "./app/Topbar";
import { Toasts } from "./app/Toasts";
import { WindowControls } from "./app/WindowControls";
import { CommandPalette, useShellShortcuts } from "./app/CommandPalette";
import { useThemeSync } from "./app/theme";
import { AskHost } from "./ui/dialog";
import { DiscoveryDialogs } from "./screens/discover/parts";
import { NewStreamerDialog } from "./app/NewStreamer";
import { Empty, Spinner } from "./ui/kit";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { Screen } from "./screens/Screen";
import { Tour } from "./screens/WhatsNew";

const Setup = lazy(() => import("./screens/Setup"));
const ClipDialog = lazy(() =>
	import("./screens/clip/ClipDialog").then((m) => ({ default: m.ClipDialog })),
);

startSnapshot();

export const App = () => {
	const data = useSnapshot();
	const error = useSnapshotError();
	const route = useRoute();
	const openClipId = useOpenClip();
	const shell = useShell();
	const setupOpen = !!data && (shell.setup ?? data.settings.setupDone !== true);
	const handleThemeRef = useThemeSync(data?.settings);
	useShellShortcuts();
	return (
		<QueryClientProvider client={queryClient}>
			<div
				ref={handleThemeRef}
				className="relative flex h-full bg-bg font-sans text-text antialiased"
			>
				<div className="electrobun-webkit-app-region-drag absolute inset-x-0 top-0 z-30 h-11" />
				<WindowControls />
				{setupOpen ? (
					<Suspense fallback={null}>
						<Setup data={data} />
					</Suspense>
				) : (
					<>
						<Sidebar />
						<main
							id="main"
							className="relative mt-11 mr-2 mb-2 min-w-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto rounded-2xl border border-line"
						>
							<Topbar />
							<Banner />
							<ErrorBoundary key={`${route.view}:${route.id ?? ""}`}>
								<Suspense
									fallback={
										<div className="grid place-items-center py-24">
											<Spinner />
										</div>
									}
								>
									{data ? (
										<Screen data={data} act={act} />
									) : error ? (
										<div className="p-8">
											<Empty icon="warn" title="Cutsy couldn't open your workspace">
												{error}
											</Empty>
										</div>
									) : (
										<div className="grid place-items-center py-24">
											<Spinner />
										</div>
									)}
								</Suspense>
							</ErrorBoundary>
						</main>
					</>
				)}
				<CommandPalette />
				<AskHost />
				<DiscoveryDialogs />
				{openClipId && (
					<Suspense fallback={null}>
						<ClipDialog />
					</Suspense>
				)}
				<NewStreamerDialog />
				<Tour />
				<Toasts />
			</div>
		</QueryClientProvider>
	);
};

export default App;
