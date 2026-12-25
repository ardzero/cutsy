import { version } from "../../shared/version";
import {
	newIssueURL,
	REPO,
	WHATS_NEW_URL,
	type ReleaseChannel,
} from "../../shared/release";
import { useState } from "react";
import type { Action, InstallState, Snapshot } from "../../shared/model";
import type { MaintenanceRequest } from "../../shared/maintenance";
import { api } from "../lib/api";
import { errorText, navigate, startSetup, toast, tryAct, useRoute } from "../lib/store";
import { invalidateResources, useLive } from "../lib/resource";
import { ask } from "../ui/dialog";
import {
	Button,
	buttonClass,
	Card,
	FieldRow,
	Icon,
	Page,
	Pill,
	Segmented,
	SkeletonText,
	SliderRow,
	Spinner,
	TextArea,
	TextInput,
	Toggle,
} from "../ui/kit";
import { cn } from "cn";
import { IS_MAC, MOD } from "../app/CommandPalette";
import { DEFAULT_TRANSLUCENCY, opacityFor } from "../app/theme";

const sections = [
	["speech", "Speech models", "Local transcription", "chat"],
	["storage", "Storage", "Files and video tools", "folder"],
	["updates", "Updates", "Version, channel and bugs", "down"],
	["app", "App", "About Cutsy", "settings"],
	["appearance", "Appearance", "Theme and glass", "moon"],
] as const;

const useMaintenance = () => {
	const [busy, setBusy] = useState(false);
	const handleRequest = async (request: MaintenanceRequest) => {
		setBusy(true);
		try {
			const result = await api.maintenance(request);
			if (result && "removed" in result)
				toast(
					result.removed
						? "Removed " + result.removed + " unused files."
						: "No files needed cleaning.",
				);
			invalidateResources("settings:");
		} catch (error) {
			toast(errorText(error), "error");
		} finally {
			setBusy(false);
		}
	};
	return { busy, handleRequest };
};

const TOOL_NAMES: Record<string, string> = {
	"speech-en": "English",
	"speech-ar": "Arabic",
	ffmpeg: "FFmpeg",
	ffprobe: "FFprobe",
	sherpa: "Speech engine",
	"yt-dlp": "Video downloader",
	deno: "Deno",
	"face-detector": "Face detector",
};

const toMB = (bytes: number) => (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0);

/* One tool's install state: download progress, unpacking, or the last error with its cause. */
const InstallStatus = ({ install }: { install: InstallState }) =>
	install.stage === "failed" ? (
		<p role="alert" className="text-sm break-words text-bad">
			Couldn't install: {install.error}
		</p>
	) : (
		<div className="grid gap-1">
			<progress
				aria-label="Install progress"
				className="h-1 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-strong [&::-webkit-progress-value]:bg-fg"
				value={install.stage === "install" ? undefined : install.bytes}
				max={install.total || undefined}
			/>
			<span className="text-xs text-dim tabular-nums">
				{install.stage === "install"
					? "Unpacking…"
					: install.total
						? `${toMB(install.bytes)} of ${toMB(install.total)} MB`
						: `${toMB(install.bytes)} MB`}
			</span>
		</div>
	);

export const Tools = ({
	data: { tools, installs },
	speech,
}: {
	data: Pick<Snapshot, "tools" | "installs">;
	speech: boolean;
}) => {
	const [busy, setBusy] = useState("");
	const handleTools = async (id: string, action: Action) => {
		if (
			action.type === "removeTool" &&
			!(await ask(
				"Remove Arabic speech model?",
				"Download it again before transcribing Arabic videos.",
				"Remove",
				true,
			))
		)
			return;
		setBusy(id);
		const result = await tryAct(action);
		setBusy("");
		if (result.ok)
			toast(
				action.type === "removeTool" ? "Model removed." : "Installation complete.",
				"ok",
			);
	};
	const rows = Object.entries(tools).filter(
		([id]) => id.startsWith("speech-") === speech,
	);
	return (
		<div className="grid gap-3">
			<p className="text-sm text-dim">
				{speech
					? "Speech models transcribe videos locally on this device. English is the default."
					: "Install the required video tools and the English speech model."}
			</p>
			{rows.map(([id, ready]) => {
				const install = installs[id];
				const active = install && install.stage !== "failed";
				return (
					<div key={id} className="grid gap-2 border-t border-line pt-3">
						<div className="flex items-center gap-3">
							<span className="flex-1">{TOOL_NAMES[id] ?? id}</span>
							{busy === id && !install ? (
								<Spinner />
							) : (
								<>
									<Pill>
										{active
											? install.stage === "install"
												? "Installing"
												: "Downloading"
											: ready
												? "Installed"
												: "Not installed"}
									</Pill>
									{(id === "speech-ar" || id === "speech-en") &&
										(!ready || id === "speech-ar") &&
										!active && (
											<Button
												size="sm"
												disabled={!!busy}
												onClick={() =>
													handleTools(id, {
														type: ready ? "removeTool" : "installSpeech",
														id,
													})
												}
											>
												{ready ? "Remove" : install ? "Retry" : "Download"}
											</Button>
										)}
								</>
							)}
						</div>
						{install && !ready && <InstallStatus install={install} />}
					</div>
				);
			})}
			{!speech && (
				<Button
					className="justify-self-start"
					variant="primary"
					disabled={
						!!busy ||
						Object.entries(tools).every(([id, ready]) => ready || id === "speech-ar")
					}
					onClick={() => handleTools("all", { type: "setupTools" })}
				>
					{busy
						? "Installing…"
						: rows.some(([id]) => installs[id]?.stage === "failed")
							? "Retry missing tools"
							: "Install missing tools"}
				</Button>
			)}
		</div>
	);
};

const Storage = ({ data: snapshot }: { data: Snapshot }) => {
	const { data, error } = useLive("settings:storage", () =>
		api.maintenance({ type: "storage" }),
	);
	const { busy, handleRequest } = useMaintenance();
	const [move, setMove] = useState(true);
	const handleCleanup = async () => {
		if (
			await ask(
				"Clean up unused files?",
				"If space is low, Cutsy can remove old, unused media. This cannot be undone.",
				"Clean up",
				true,
			)
		)
			await handleRequest({ type: "storageCleanup" });
	};
	if (error && !data) return <p>{error}</p>;
	return (
		<>
			<div className="flex flex-wrap gap-6">
				{[
					[data?.used_gb, "Workspace"],
					[data?.free_gb, "Free"],
					[data?.total_gb, "Drive capacity"],
				].map(([amount, label]) => (
					<div key={label}>
						{amount === undefined ? (
							<SkeletonText className="w-20 text-lg" />
						) : (
							<b className="block text-lg">{amount} GB</b>
						)}
						<span className="text-xs text-dim">{label}</span>
					</div>
				))}
			</div>
			<p className="min-h-[calc(1lh+1.5rem)] rounded-lg bg-muted p-3 text-sm break-all">
				{data?.path}
			</p>
			{data?.full && (
				<p className="text-bad">
					Free at least {data.min_free_gb} GB on this drive to continue.
				</p>
			)}
			{data?.fixed ? (
				<p className="text-sm text-dim">
					CUTSY_DATA sets the workspace folder for this session.
				</p>
			) : data?.pending ? (
				<div className="grid gap-2 break-all">
					Restart Cutsy to switch to {data.pending}
					<Button
						disabled={busy}
						onClick={() => handleRequest({ type: "storageCancel" })}
					>
						Cancel folder change
					</Button>
				</div>
			) : (
				<Toggle
					label="Move existing files"
					help="The new folder takes effect after restarting Cutsy."
					checked={move}
					onChange={setMove}
				/>
			)}
			<div className="flex flex-wrap gap-2">
				<Button disabled={busy} onClick={() => handleRequest({ type: "storageOpen" })}>
					Open folder
				</Button>
				<Button
					disabled={busy || !data || data.fixed || !!data.pending}
					onClick={() => handleRequest({ type: "storageChoose", move })}
				>
					Choose folder
				</Button>
				<Button disabled={busy} onClick={handleCleanup}>
					Clean up
				</Button>
			</div>
			<h3 className="mt-2 font-semibold">Video tools</h3>
			<Tools data={snapshot} speech={false} />
		</>
	);
};

const CHANNEL_LABELS = { stable: "Stable", nightly: "Nightly" } as const;
const OS_LABELS: Record<string, string> = {
	darwin: "macOS",
	win32: "Windows",
	linux: "Linux",
};

type UpdateState = Awaited<
	ReturnType<typeof api.maintenance<{ type: "updates" }>>
>["state"];

/* Phases where an install is actually moving; the rest leave the buttons usable. */
const INSTALL_STEPS: Partial<Record<UpdateState["phase"], string>> = {
	checking: "Checking for updates",
	downloading: "Downloading",
	verifying: "Verifying",
	backingUp: "Backing up this version",
	installing: "Installing",
	restarting: "Restarting",
	awaitingLaunch: "Restarting",
	rollingBack: "Restoring the previous version",
};

const Updates = () => {
	// What this copy knows shows at once, while the check asks the internet for a newer one.
	const known = useLive("settings:update-state", async () => {
		const result = await api.maintenance({ type: "updates", check: false });
		return result.state;
	});
	const checked = useLive("settings:updates", async () => {
		const result = await api.maintenance({ type: "updates" });
		return result.state;
	});
	const { loading } = checked;
	const error = checked.error || known.error;
	const data = loading ? (known.data ?? checked.data) : (checked.data ?? known.data);
	const { busy, handleRequest } = useMaintenance();
	const handleInstall = async () => {
		if (
			await ask(
				"Install update?",
				"Cutsy will restart to finish installing the update.",
				"Install",
			)
		)
			await handleRequest({ type: "updateInstall" });
	};
	const handleChannel = async (channel: ReleaseChannel) => {
		const name = CHANNEL_LABELS[channel];
		const risk =
			channel === "nightly"
				? "Nightly gets new features first and can break."
				: "Stable may be older than the build you are on.";
		if (
			await ask(
				`Switch to ${name}?`,
				`${risk} Cutsy backs up your library, installs the ${name} build in place of this one and restarts. Your videos, clips and settings stay.`,
				"Switch",
			)
		)
			await handleRequest({ type: "updateChannel", channel });
	};
	if (!data) return error ? <p>{error}</p> : null;
	const current = data.channel;
	const switchingTo = data.switching ? CHANNEL_LABELS[data.switching] : "";
	// Loading this tab runs a check, so an empty result means the check found nothing newer.
	const upToDate = data.can && !data.error && !data.doing && !data.version;
	const step = INSTALL_STEPS[data.phase];
	const status =
		data.why ||
		data.error ||
		(step
			? `${switchingTo ? `Switching to ${switchingTo} · ` : ""}${step} · ${data.percent}%`
			: data.manual && data.phase === "waiting"
				? `${switchingTo || data.version || "The update"} installs when Cutsy is idle.`
				: data.version && `Available version · ${data.version}`);
	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<p className="text-sm font-medium">Release channel</p>
					<p className="text-xs text-dim">
						{data.channel
							? data.canSwitch
								? "Nightly gets features first. Switching keeps your library."
								: "Switching channels is available on macOS for now."
							: "Development builds do not use a release channel."}
					</p>
				</div>
				{data.channel && (
					<Segmented
						label="Release channel"
						value={data.channel}
						items={(["stable", "nightly"] as const).map((channel) => ({
							value: channel,
							label: CHANNEL_LABELS[channel],
							disabled:
								channel !== data.channel && (!data.canSwitch || busy || Boolean(step)),
						}))}
						onChange={(channel) => {
							if (channel !== data.channel) void handleChannel(channel);
						}}
					/>
				)}
			</div>
			<div>
				<p>
					Installed version · {version}
					{data.channel && <Pill className="ml-2">{CHANNEL_LABELS[data.channel]}</Pill>}
				</p>
				{upToDate ? (
					<output className="flex items-center gap-1.5 text-dim">
						{!loading && <Icon name="check" className="size-4 text-text" />}
						{loading ? "Checking for updates…" : "Cutsy is up to date."}
					</output>
				) : (
					<p className="text-dim">{status}</p>
				)}
			</div>
			<Toggle
				label="Automatic updates"
				help="Install when Cutsy is idle."
				checked={data.auto}
				disabled={busy || (!data.can && !data.auto)}
				onChange={(on) => handleRequest({ type: "updateAuto", on })}
			/>
			<div className="flex gap-2">
				<Button
					disabled={busy || loading || !data.can}
					onClick={() => invalidateResources("settings:updates")}
				>
					{loading ? "Checking…" : upToDate ? "Check again" : "Check for updates"}
				</Button>
				{data.can && data.version && !data.switching && !step && (
					<Button disabled={busy} onClick={handleInstall}>
						Install update
					</Button>
				)}
				{data.switching && current && data.phase === "waiting" && (
					<Button
						disabled={busy}
						onClick={() => handleRequest({ type: "updateChannel", channel: current })}
					>
						Cancel switch
					</Button>
				)}
			</div>
			<BugReport state={data} />
		</>
	);
};

/* Opens a prefilled GitHub issue; the app holds no GitHub credentials. */
const BugReport = ({ state }: { state: UpdateState }) => {
	const [title, setTitle] = useState("");
	const [details, setDetails] = useState("");
	const body = [
		"### What happened",
		details.trim() || "_What did you do, what did you expect, and what went wrong?_",
		"### Environment",
		`- Cutsy ${version} (${state.channel ? CHANNEL_LABELS[state.channel] : "dev"})\n- ${OS_LABELS[state.os] ?? state.os} ${state.arch}`,
	].join("\n\n");
	return (
		<section
			className="grid gap-3 border-t border-line pt-5"
			aria-labelledby="bug-report"
		>
			<div>
				<h3 id="bug-report" className="font-semibold">
					Report a bug
				</h3>
				<p className="text-xs text-dim">
					Opens a prefilled GitHub issue in your browser. Submitting needs a GitHub
					account.
				</p>
			</div>
			<FieldRow label="Title" htmlFor="bug-title">
				<TextInput
					id="bug-title"
					value={title}
					placeholder="Captions drift after trimming a clip"
					onChange={(event) => setTitle(event.target.value)}
				/>
			</FieldRow>
			<FieldRow label="What happened" htmlFor="bug-details">
				<TextArea
					id="bug-details"
					value={details}
					placeholder="Steps to reproduce, what you expected, what happened instead"
					onChange={(event) => setDetails(event.target.value)}
				/>
			</FieldRow>
			<a
				className={cn(buttonClass(), "w-fit")}
				href={newIssueURL(title.trim(), body)}
				target="_blank"
				rel="noreferrer"
			>
				<Icon name="github" />
				Open GitHub issue
				<Icon name="upright" />
			</a>
		</section>
	);
};

const Appearance = ({ settings }: { settings: Snapshot["settings"] }) => {
	const solid = Boolean(settings.reduceTransparency);
	const [value, setValue] = useState(
		Number(settings.translucency ?? DEFAULT_TRANSLUCENCY),
	);
	const handleSave = (patch: Snapshot["settings"]) =>
		tryAct({ type: "saveSettings", settings: patch });
	const handleTranslucency = (next: number) => {
		setValue(next);
		document.documentElement.style.setProperty("--bg-opacity", opacityFor(next));
	};
	const handleCommit = async (translucency: number) => {
		if (!(await handleSave({ translucency })).ok)
			handleTranslucency(Number(settings.translucency ?? DEFAULT_TRANSLUCENCY));
	};
	const handleReset = () => {
		handleTranslucency(DEFAULT_TRANSLUCENCY);
		void handleCommit(DEFAULT_TRANSLUCENCY);
	};
	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<span className="text-sm font-medium">Color theme</span>
				<Segmented
					label="Color theme"
					value={String(settings.theme ?? "system")}
					items={[
						{ value: "system", label: "Follow system" },
						{ value: "light", label: "Light" },
						{ value: "dark", label: "Dark" },
					]}
					onChange={(theme) => handleSave({ theme })}
				/>
			</div>
			<Toggle
				label="Reduce transparency"
				help="Use solid backgrounds for readability."
				checked={solid}
				onChange={(reduceTransparency) => handleSave({ reduceTransparency })}
			/>
			{!solid && (
				<>
					<Toggle
						label="Always transparent"
						help={
							IS_MAC
								? "Keep the blur when Cutsy is in the background."
								: "Keep the blur when Cutsy is in the background. Needs Windows 11 22H2 or newer."
						}
						checked={Boolean(settings.alwaysTransparent)}
						onChange={(alwaysTransparent) => handleSave({ alwaysTransparent })}
					/>
					<SliderRow
						label="Translucency"
						min={0}
						max={100}
						value={value}
						text={`${value}%`}
						onChange={handleTranslucency}
						onCommit={handleCommit}
						onReset={value === DEFAULT_TRANSLUCENCY ? undefined : handleReset}
					/>
				</>
			)}
		</>
	);
};

export const Settings = ({ data }: { data: Snapshot }) => {
	const route = useRoute();
	const [tab, label] = sections.find(([id]) => id === route.tab) ?? sections[0];
	return (
		<Page className="grid items-start gap-6 lg:grid-cols-[215px_minmax(0,1fr)]">
			<nav
				aria-label="Settings sections"
				className="grid grid-cols-2 gap-1 lg:grid-cols-1"
			>
				{sections.map(([id, name, help, icon]) => (
					<button
						key={id}
						type="button"
						aria-current={tab === id ? "page" : undefined}
						onClick={() => navigate({ view: "settings", tab: id })}
						className={cn(
							"flex items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-muted",
							{ "bg-strong": tab === id },
						)}
					>
						<Icon name={icon} />
						<span>
							<b className="block text-sm font-medium">{name}</b>
							<small className="text-xs text-dim">{help}</small>
						</span>
					</button>
				))}
			</nav>
			<Card className="grid min-w-0 gap-5 p-6">
				<h2 className="text-lg font-semibold">{label}</h2>
				{tab === "speech" && <Tools data={data} speech />}
				{tab === "storage" && <Storage data={data} />}
				{tab === "updates" && <Updates />}
				{tab === "appearance" && <Appearance settings={data.settings} />}
				{tab === "app" && (
					<>
						<div>
							<h3 className="font-semibold">Cutsy</h3>
							<p className="text-dim">Version {version} · GPL-3.0-only</p>
						</div>
						<p>
							Press {MOD}P to open commands, {MOD}I to add a video or {MOD}Q to quit
							Cutsy.
						</p>
						<div className="flex gap-2">
							<Button onClick={startSetup}>Run setup again</Button>
							<a
								className={buttonClass()}
								href={WHATS_NEW_URL}
								target="_blank"
								rel="noreferrer"
							>
								What's new
								<Icon name="upright" />
							</a>
							<Button onClick={() => navigate({ view: "ai" })}>AI settings</Button>
						</div>
						<a
							className="inline-flex w-fit items-center gap-1 underline"
							href={REPO}
							target="_blank"
							rel="noreferrer"
						>
							Source code
							<Icon name="upright" className="size-3.5" />
						</a>
					</>
				)}
			</Card>
		</Page>
	);
};
