import { useCallback, useEffect, useState, useRef } from "react";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { createAgent } from "@ui-sdk/react/agent";
import { api } from "./lib/api";
import { Button, Empty } from "./components/controls";
import { ImportDialog } from "./components/ImportDialog";
import { ClipEditor } from "./components/ClipEditor";
import { Settings } from "./components/Settings";
import { CommandPalette, type ShellCommand } from "./components/CommandPalette";
import { useShellShortcuts } from "./lib/shortcuts";
import { Icon } from "./components/Icon";
import { ClipCard, Thumbnail } from "./components/ClipCard";
import { Creators } from "./components/Creators";
import type { Snapshot, Action, Job } from "../shared/model";

type Page = "workspace" | "library" | "creators" | "settings";
export const agent = createAgent();
function useTheme(settings: Record<string, unknown> | undefined) {
	useEffect(() => {
		const media = window.matchMedia("(prefers-color-scheme: dark)");
		const apply = () => {
			document.documentElement.dataset.theme =
				settings?.theme === "system" || !settings?.theme
					? media.matches
						? "dark"
						: "light"
					: String(settings.theme);
			document.documentElement.dataset.solid = settings?.reduceTransparency
				? "true"
				: "false";
		};
		apply();
		media.addEventListener("change", apply);
		return () => media.removeEventListener("change", apply);
	}, [settings?.theme, settings?.reduceTransparency]);
}
export function App() {
	const [data, setData] = useState<Snapshot | null>(null);
	const [error, setError] = useState("");
	const [page, setPage] = useState<Page>("workspace");
	const [importing, setImporting] = useState(false);
	const [selected, setSelected] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const [notice, setNotice] = useState("");
	const [paletteOpen, setPaletteOpen] = useState(false);
	const [collapsed, setCollapsed] = useState(false);
	const sidebarToggle = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (data) setCollapsed(Boolean(data.settings.sidebarCollapsed));
	}, [data?.settings.sidebarCollapsed]);
	const refresh = useCallback(async () => {
		try {
			setData(await api.snapshot());
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
	}, []);
	useEffect(() => {
		void refresh();
		const unsubscribe = api.onChanged(() => {
			void refresh();
		});
		void api.ready();
		return unsubscribe;
	}, [refresh]);
	useTheme(data?.settings);

	const act = useCallback(
		async (action: Action) => {
			setError("");
			try {
				const result = await api.action(action);
				await refresh();
				return result;
			} catch (e) {
				const message = e instanceof Error ? e.message : String(e);
				setError(message);
				throw e;
			}
		},
		[refresh],
	);
	function navigate(next: Page) {
		setPage(next);
		setSelected(null);
		setSearch("");
	}
	function toggleSidebar() {
		sidebarToggle.current?.focus();
		setCollapsed((current) => !current);
		void act({ type: "saveSettings", settings: { sidebarCollapsed: !collapsed } });
	}
	const commands: ShellCommand[] = [
		{
			id: "import",
			label: "Import video",
			shortcut: "⌘I",
			run: () => setImporting(true),
		},
		{
			id: "sidebar",
			label: collapsed ? "Expand sidebar" : "Collapse sidebar",
			shortcut: "⌘B / ⌘\\",
			run: toggleSidebar,
		},
		{
			id: "commands",
			label: "Open command palette",
			shortcut: "⌘P",
			run: () => setPaletteOpen((current) => !current),
		},
		{
			id: "settings",
			label: "Open settings",
			shortcut: "⌘,",
			run: () => navigate("settings"),
		},
		{
			id: "workspace",
			label: "Open workspace",
			shortcut: "⌘1",
			run: () => navigate("workspace"),
		},
		{
			id: "library",
			label: "Open clip library",
			shortcut: "⌘2",
			run: () => navigate("library"),
		},
		{
			id: "creators",
			label: "Open creators",
			shortcut: "⌘3",
			run: () => navigate("creators"),
		},
	];
	useShellShortcuts(commands);
	useEffect(() => {
		const listener = (event: Event) =>
			commands
				.find((command) => command.id === (event as CustomEvent<string>).detail)
				?.run();
		window.addEventListener("cutsy-shell", listener);
		return () => window.removeEventListener("cutsy-shell", listener);
	}, [commands]);
	const clip = data?.clips.find((c) => c.id === selected);
	const jobs = data?.jobs.filter((j) => j.kind !== "render") ?? [];
	const active =
		data?.jobs.filter((j) => j.state === "running" || j.state === "queued") ?? [];
	const ready = data?.clips.filter((c) => c.file && c.state === "succeeded") ?? [];
	return (
		<div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
			<Button
				ref={sidebarToggle}
				className="sidebar-toggle electrobun-webkit-app-region-no-drag"
				aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
				title="Toggle sidebar (⌘B or ⌘\\)"
				onClick={toggleSidebar}
			>
				<Icon name="sidebar" />
			</Button>
			<aside className="sidebar" inert={collapsed}>
				<div className="window-drag electrobun-webkit-app-region-drag" />
				<div className="brand">
					<span className="brand-mark" aria-hidden="true">
						<Icon name="cut" size={26} />
					</span>
					<strong>Cutsy</strong>
				</div>

				<nav aria-label="Workspace navigation">
					{(
						[
							["workspace", "Workspace"],
							["library", "Clip library"],
							["creators", "Creators"],
							["settings", "Settings"],
						] as const
					).map(([id, label]) => (
						<Button
							key={id}
							className={`nav-item ${page === id ? "active" : ""}`}
							onClick={() => navigate(id)}
						>
							<Icon name={id} />
							{label}
							{id === "library" && ready.length > 0 && (
								<span className="nav-count">{ready.length}</span>
							)}
						</Button>
					))}
				</nav>
				<div className="sidebar-bottom">
					<div className="local-status">
						<span className="status-dot" />
						Everything starts on your Mac
					</div>
					<Button className="provider-summary" onClick={() => navigate("settings")}>
						<span className="provider-symbol" aria-hidden="true">
							<Icon name="ai" size={23} />
						</span>
						<span>
							{data?.ai.provider ?? "Your AI"}
							<span className="muted block">
								{data?.ai.hasKey ||
								["ollama", "lmstudio", "custom"].includes(data?.ai.provider ?? "")
									? "Provider configured"
									: "Connect your AI"}
							</span>
						</span>
					</Button>
				</div>
			</aside>
			<main className="main-shell">
				<header className="topbar electrobun-webkit-app-region-drag">
					<span className="window-page-title">
						{clip
							? "Clip editor"
							: page === "workspace"
								? "Workspace"
								: page === "library"
									? "Clip library"
									: page === "creators"
										? "Creators"
										: "Settings"}
					</span>
					<div className="topbar-actions electrobun-webkit-app-region-no-drag">
						<Button onClick={() => setPaletteOpen(true)} title="Command palette (⌘P)">
							Search commands <kbd>⌘P</kbd>
						</Button>
						<span className="muted">
							{active.length
								? `${active.length} jobs in progress`
								: data?.events.some((e) => !e.read)
									? "New activity"
									: "No active jobs"}
						</span>
						<Button
							onClick={() => {
								setNotice(data?.events[0]?.title ?? "No notifications yet");
								void act({ type: "readEvents" });
							}}
						>
							Activity{data?.events.some((e) => !e.read) ? " ●" : ""}
						</Button>
					</div>
				</header>
				<div className="content">
					{error && (
						<div role="alert" className="error-banner">
							<span>{error}</span>
							<Button onClick={() => setError("")}>Dismiss error</Button>
						</div>
					)}
					{notice && (
						<div role="status" className="notice">
							<span>{notice}</span>
							<Button onClick={() => setNotice("")}>Dismiss notice</Button>
						</div>
					)}
					{!data ? (
						<Empty title="Opening your workspace">Loading local data…</Empty>
					) : clip ? (
						<ClipEditor
							key={clip.id}
							clip={clip}
							act={act}
							onClose={() => setSelected(null)}
						/>
					) : page === "settings" ? (
						<Settings data={data} act={act} />
					) : page === "creators" ? (
						<Creators creators={data.creators} act={act} />
					) : (
						<>
							{!data.settings.setupDone && (
								<section className="setup-banner">
									<div>
										<span className="eyebrow">Welcome to your editing desk</span>
										<h2>A little setup. Then your first clip.</h2>
										<p>
											Install the verified video tools and a local speech model, then
											choose your AI provider.
										</p>
									</div>
									<div className="button-row">
										<Button className="primary" onClick={() => navigate("settings")}>
											Set up Cutsy
										</Button>
										<Button
											onClick={() =>
												act({ type: "saveSettings", settings: { setupDone: true } })
											}
										>
											I’ve configured this
										</Button>
									</div>
								</section>
							)}
							<section className="section-heading workspace-heading">
								<div>
									<h1>{page === "workspace" ? "Videos" : "Clip library"}</h1>
									<p className="muted">
										{page === "workspace"
											? "Your source videos and the moments inside them."
											: "Preview, refine and export your clips."}
									</p>
								</div>
								<Button className="subtle-import" onClick={() => setImporting(true)}>
									<Icon name="add" /> Import video <kbd>⌘I</kbd>
								</Button>
							</section>
							{page === "workspace" && (
								<>
									{jobs.length ? (
										<div className="source-list">
											{jobs
												.filter((j) =>
													j.title.toLowerCase().includes(search.toLowerCase()),
												)
												.map((job) => (
													<JobRow
														key={job.id}
														job={job}
														count={data.clips.filter((c) => c.jobId === job.id).length}
														act={act}
														onOpen={() => {
															const first = data.clips.find((c) => c.jobId === job.id);
															if (first) setSelected(first.id);
															else setNotice(job.error ?? job.stage);
														}}
													/>
												))}
										</div>
									) : (
										<Empty
											title="Your next clip starts here"
											action={
												<Button className="primary" onClick={() => setImporting(true)}>
													Import your first video
												</Button>
											}
										>
											Drop into a new workflow with a YouTube, Twitch or Kick link, or
											choose a video from your Mac.
										</Empty>
									)}
								</>
							)}
							<div className="section-heading">
								<h2>{page === "workspace" ? "Recent clips" : "All clips"}</h2>
								<span className="muted">{ready.length} ready to export</span>
							</div>
							{data.clips.length ? (
								<div className="clip-grid">
									{data.clips
										.filter((c) => c.title.toLowerCase().includes(search.toLowerCase()))
										.map((item) => (
											<ClipCard
												key={item.id}
												clip={item}
												onOpen={() => setSelected(item.id)}
											/>
										))}
								</div>
							) : page === "library" ? (
								<Empty
									title="Your clip library is waiting"
									action={
										<Button className="primary" onClick={() => setImporting(true)}>
											Import a video
										</Button>
									}
								>
									Finished clips appear here with their captions, styles and posting
									details.
								</Empty>
							) : (
								<p className="muted">Your finished clips will appear here.</p>
							)}
						</>
					)}
				</div>
			</main>
			<CommandPalette open={paletteOpen} setOpen={setPaletteOpen} commands={commands} />
			{data && (
				<ImportDialog
					open={importing}
					onOpenChange={setImporting}
					act={act}
					templates={data.templates}
					creators={data.creators}
				/>
			)}
		</div>
	);
}
function JobRow({
	job,
	count,
	act,
	onOpen,
}: {
	job: Job;
	count: number;
	act: (action: Action) => Promise<unknown>;
	onOpen: () => void;
}) {
	return (
		<article className="source-row">
			<Thumbnail jobId={job.id} className="source-thumbnail" />
			<div className="source-details">
				<Button className="text-button" onClick={onOpen}>
					{job.title}
				</Button>
				<p className={job.error ? "error-text" : "muted"}>
					{job.error ??
						`${job.stage}${count ? ` · ${count} ${count === 1 ? "clip" : "clips"}` : ""}`}
				</p>
				{job.state === "running" && (
					<Progress value={job.progress} aria-label={`Progress for ${job.title}`}>
						<ProgressTrack>
							<ProgressIndicator />
						</ProgressTrack>
					</Progress>
				)}
			</div>
			<span className={`state-badge ${job.state}`}>
				{job.state === "succeeded" ? "Complete" : job.state}
			</span>
			{["running", "queued"].includes(job.state) ? (
				<Button onClick={() => act({ type: "cancelJob", id: job.id })}>Cancel job</Button>
			) : job.state === "failed" || job.state === "cancelled" ? (
				<Button onClick={() => act({ type: "retryJob", id: job.id })}>Retry job</Button>
			) : (
				<Button onClick={onOpen}>View clips</Button>
			)}
		</article>
	);
}
export default App;
