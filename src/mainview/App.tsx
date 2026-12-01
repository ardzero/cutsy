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
import { VideoComposer } from "./components/VideoComposer";
import { LibraryIcon } from "./components/LibraryIcon";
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
			label: "Open Home",
			shortcut: "⌘1",
			run: () => navigate("workspace"),
		},
		{
			id: "library",
			label: "Open All videos",
			shortcut: "⌘2",
			run: () => navigate("library"),
		},
		{
			id: "creators",
			label: "Open Streamers",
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
	const title = {
		workspace: "Home",
		library: "All videos",
		creators: "Streamers",
		settings: "Settings",
	}[page];
	const subtitle = {
		workspace: `Good morning. ${data?.creators.length ?? 0} streamers.`,
		library: "Every video and recording.",
		creators: "Clipped live, 24/7.",
		settings: "Your AI key, apps and storage.",
	}[page];
	return (
		<div className={`app workspace-shell ${collapsed ? "collapsed" : ""}`}>
			<div className="native-drag electrobun-webkit-app-region-drag" />
			<aside className="side" aria-label="Sidebar">
				<div className="side-head">
					<strong className="cutsy-wordmark">
						<Icon name="cut" size={28} />
						<span>Cutsy</span>
					</strong>
					<Button
						ref={sidebarToggle}
						className="icon-btn sidebar-control"
						aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
						title="Toggle sidebar (⌘B or ⌘\)"
						onClick={toggleSidebar}
					>
						<LibraryIcon name="sidebar" />
					</Button>
				</div>
				<nav className="nav" aria-label="Main">
					{(
						[
							["workspace", "home", "Home"],
							["library", "film", "All videos"],
							["creators", "radio", "Streamers"],
						] as const
					).map(([id, icon, label]) => (
						<Button
							key={id}
							className={`nav-item ${page === id ? "on" : ""}`}
							onClick={() => navigate(id)}
							title={label}
						>
							<LibraryIcon name={icon} />
							<span className="label">{label}</span>
							{id === "library" && jobs.length > 0 && (
								<span className="count">{jobs.length}</span>
							)}
						</Button>
					))}
					<Button
						className="nav-item"
						disabled
						title="Campaign parity implementation pending"
					>
						<LibraryIcon name="money" />
						<span className="label">Campaigns</span>
					</Button>
					<Button className="nav-item" disabled title="Scheduling implementation pending">
						<LibraryIcon name="cal" />
						<span className="label">Schedule</span>
					</Button>
					<h4>
						<span>Your streamers</span>
					</h4>
					{data?.creators.map((creator) => (
						<Button
							key={creator.id}
							className="nav-item"
							title={creator.name}
							onClick={() => navigate("creators")}
						>
							<span className="avatar">{creator.name.slice(0, 1)}</span>
							<span className="label">{creator.name}</span>
						</Button>
					))}
					<Button
						className="nav-item"
						title="New streamer"
						onClick={() => navigate("creators")}
					>
						<LibraryIcon name="plusc" />
						<span className="label">New streamer</span>
					</Button>
				</nav>
				<div className="side-foot">
					<Button
						className="nav-item"
						disabled
						title="Style editor parity implementation pending"
					>
						<LibraryIcon name="sliders" />
						<span className="label">Styles</span>
					</Button>
					<Button
						className={`nav-item ${page === "settings" ? "on" : ""}`}
						onClick={() => navigate("settings")}
						title="Settings (⌘,)"
					>
						<LibraryIcon name="cog" />
						<span className="label">Settings</span>
					</Button>
					<Button
						className="ai-card"
						onClick={() => navigate("settings")}
						title="AI service and key"
					>
						<span className="ai-ic">
							<LibraryIcon name="bolt" />
						</span>
						<span className="ai-tx">
							<small>AI</small>
							<b>
								{data?.ai.hasKey ||
								["custom", "ollama", "lmstudio"].includes(data?.ai.provider ?? "")
									? data?.ai.provider
									: "Not set up"}
							</b>
						</span>
					</Button>
					<div className="me">
						<Button
							className="me-btn"
							onClick={() => setPaletteOpen(true)}
							title="Commands (⌘P)"
						>
							<LibraryIcon name="menu" />
							<span className="who">
								<b>More</b>
								<span>AI, tour, updates</span>
							</span>
						</Button>
						<Button
							className="icon-btn bell"
							aria-label="Notifications"
							onClick={() => {
								setNotice(data?.events[0]?.title ?? "No notifications yet");
								void act({ type: "readEvents" });
							}}
						>
							<LibraryIcon name="bell" />
							{data?.events.some((e) => !e.read) && (
								<span className="dotn">
									{data.events.filter((event) => !event.read).length}
								</span>
							)}
						</Button>
					</div>
				</div>
			</aside>
			<main id="main">
				<header className="topbar">
					<div className="titles">
						<h1 id="title">{clip ? "Clip editor" : title}</h1>
						<p id="subtitle">{subtitle}</p>
					</div>
					<div className="row" id="actions">
						<a
							className="icon-btn"
							href="https://github.com/ardzero/cutsy"
							target="_blank"
							rel="noreferrer"
							aria-label="Cutsy source"
						>
							<LibraryIcon name="github" />
						</a>
					</div>
				</header>
				{page === "workspace" && !clip && (
					<section className="hero">
						<h2>What do you want to clip today?</h2>
						<p>Paste a link or drop in videos. You get captioned shorts back.</p>
						{data && <VideoComposer data={data} act={act} variant="big" />}
					</section>
				)}
				<div className="content">
					{error && (
						<div role="alert" className="err">
							{error}
							<Button className="btn sm" onClick={() => setError("")}>
								Dismiss error
							</Button>
						</div>
					)}
					{notice && (
						<div role="status" className="card">
							{notice}
							<Button className="btn sm" onClick={() => setNotice("")}>
								Dismiss notice
							</Button>
						</div>
					)}
					{!data ? (
						<Empty title="Loading">Opening your local workspace…</Empty>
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
							{page === "library" && (
								<VideoComposer data={data} act={act} variant="compact" />
							)}
							{!jobs.length && (
								<div className="empty">
									<LibraryIcon name="film" />
									<b>No videos yet</b>
									<p>Paste a link or upload a video above to make your first clips.</p>
								</div>
							)}
							{jobs.map((job) => (
								<section className="job" key={job.id}>
									<JobRow
										job={job}
										count={data.clips.filter((c) => c.jobId === job.id).length}
										act={act}
										onOpen={() => {
											const first = data.clips.find((c) => c.jobId === job.id);
											if (first) setSelected(first.id);
										}}
									/>
									<div className="grid">
										{data.clips
											.filter((c) => c.jobId === job.id)
											.map((item) => (
												<ClipCard
													key={item.id}
													clip={item}
													onOpen={() => setSelected(item.id)}
												/>
											))}
									</div>
								</section>
							))}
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
				<Button className="btn sm" onClick={onOpen}>
					View clips
				</Button>
			)}
		</article>
	);
}
export default App;
