import { useCallback, useEffect, useState } from "react";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { createAgent } from "@ui-sdk/react/agent";
import { api } from "./lib/api";
import { Button, Input, Empty, formatDuration } from "./components/controls";
import { ImportDialog } from "./components/ImportDialog";
import { ClipEditor } from "./components/ClipEditor";
import { Settings } from "./components/Settings";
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
	useEffect(() => {
		const handler = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key === "i") {
				event.preventDefault();
				setImporting(true);
			}
			if (event.key === "Escape") setSelected(null);
		};
		window.addEventListener("keydown", handler);
		return () => window.removeEventListener("keydown", handler);
	}, []);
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
	const clip = data?.clips.find((c) => c.id === selected);
	const jobs = data?.jobs.filter((j) => j.kind !== "render") ?? [];
	const active =
		data?.jobs.filter((j) => j.state === "running" || j.state === "queued") ?? [];
	const ready = data?.clips.filter((c) => c.file && c.state === "succeeded") ?? [];
	return (
		<div className="app-shell">
			<aside className="sidebar">
				<div className="window-drag" />
				<div className="brand">
					<span className="brand-mark" aria-hidden="true">
						✂
					</span>
					<strong>Cutsy</strong>
				</div>
				<Button className="primary import-button" onClick={() => setImporting(true)}>
					＋ Import video
				</Button>
				<nav aria-label="Workspace navigation">
					{(
						[
							["workspace", "◫", "Workspace"],
							["library", "▤", "Clip library"],
							["creators", "◉", "Creators"],
							["settings", "⚙", "Settings"],
						] as const
					).map(([id, icon, label]) => (
						<Button
							key={id}
							className={`nav-item ${page === id ? "active" : ""}`}
							onClick={() => navigate(id)}
						>
							<span aria-hidden="true">{icon}</span>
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
							✦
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
				<header className="topbar">
					<div className="breadcrumbs">
						Your workspace <span>/</span>{" "}
						{clip
							? "Clip editor"
							: page === "library"
								? "Clip library"
								: page[0].toUpperCase() + page.slice(1)}
					</div>
					<div className="topbar-actions">
						<span className="muted">
							{active.length ? `${active.length} jobs in progress` : "All caught up"}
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
							<section className="section-heading">
								<div>
									<p className="eyebrow">
										{page === "workspace"
											? "From long-form to your next moment"
											: "Your finished moments"}
									</p>
									<h1>
										{page === "workspace"
											? "Good stories deserve a shorter cut."
											: "Clip library"}
									</h1>
									<p className="muted">
										{page === "workspace"
											? "Bring in a video. Find the moments. Make them yours."
											: "Preview, refine and export your captioned vertical clips."}
									</p>
								</div>
								<Input
									className="search"
									type="search"
									aria-label="Search videos and clips"
									placeholder="Search your workspace"
									value={search}
									onValueChange={setSearch}
								/>
							</section>
							{page === "workspace" && (
								<>
									<div className="workspace-stats">
										<div>
											<strong>{jobs.length}</strong>
											<span>Imported videos</span>
										</div>
										<div>
											<strong>{ready.length}</strong>
											<span>Clips ready</span>
										</div>
										<div>
											<strong>{active.length}</strong>
											<span>In progress</span>
										</div>
									</div>
									<div className="section-heading">
										<h2>Source videos</h2>
										<Button onClick={() => setImporting(true)}>
											Add another video ↗
										</Button>
									</div>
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
											<Button
												className="clip-card"
												key={item.id}
												onClick={() => setSelected(item.id)}
											>
												<div className="clip-poster">
													<span className="play-symbol" aria-hidden="true">
														▷
													</span>
													<span className="clip-duration">
														{formatDuration(item.end - item.start)}
													</span>
													<strong>{item.hook || item.title}</strong>
												</div>
												<div className="clip-meta">
													<strong>{item.title}</strong>
													<div>
														<span>
															{item.state === "succeeded"
																? "Ready to export"
																: item.state}
														</span>
														<span>{item.score}/100</span>
													</div>
												</div>
											</Button>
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
			<div className="source-icon" aria-hidden="true">
				▻
			</div>
			<div className="source-details">
				<Button className="text-button" onClick={onOpen}>
					{job.title}
				</Button>
				<p className={job.error ? "error-text" : "muted"}>
					{job.error ?? `${job.stage}${count ? ` · ${count} clips` : ""}`}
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
