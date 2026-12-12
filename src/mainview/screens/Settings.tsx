import { version } from "../../shared/version";
import { useState } from "react";
import type { Action, Snapshot } from "../../shared/model";
import type { MaintenanceRequest } from "../../shared/maintenance";
import { api } from "../lib/api";
import { errorText, navigate, toast, tryAct, useRoute } from "../lib/store";
import { invalidateResources, useLive } from "../lib/resource";
import { ask } from "../ui/dialog";
import { Button, Card, Icon, Pill, Range, Segmented, Spinner, Toggle } from "../ui/kit";
import { cx } from "../lib/cx";
import { DEFAULT_TRANSLUCENCY, opacityFor } from "../app/theme";

const sections = [
	["apps", "Connected apps", "Posting accounts", "plug"],
	["speech", "Speech models", "Local transcription", "chat"],
	["storage", "Storage", "Files and video tools", "folder"],
	["updates", "Updates", "Version and installation", "down"],
	["app", "App", "About Cutsy", "cog"],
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

const Tools = ({ tools, speech }: { tools: Snapshot["tools"]; speech: boolean }) => {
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
	const names: Record<string, string> = {
		"speech-en": "English",
		"speech-ar": "Arabic",
		ffmpeg: "FFmpeg",
		ffprobe: "FFprobe",
		sherpa: "Speech engine",
		"yt-dlp": "Video downloader",
		deno: "Deno",
		"face-detector": "Face detector",
	};
	const rows = Object.entries(tools).filter(
		([id]) => id.startsWith("speech-") === speech,
	);
	return (
		<div className="grid gap-3">
			<p className="text-sm text-dim">
				{speech
					? "Speech models transcribe videos on this Mac. English is the default."
					: "Install the required video tools and the English speech model."}
			</p>
			{rows.map(([id, ready]) => (
				<div key={id} className="flex items-center gap-3 border-t border-line pt-3">
					<span className="flex-1">{names[id] ?? id}</span>
					{busy === id ? (
						<Spinner />
					) : (
						<>
							<Pill>{ready ? "Installed" : "Not installed"}</Pill>
							{(id === "speech-ar" || id === "speech-en") &&
								(!ready || id === "speech-ar") && (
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
										{ready ? "Remove" : "Download"}
									</Button>
								)}
						</>
					)}
				</div>
			))}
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
					{busy ? "Installing…" : "Install missing tools"}
				</Button>
			)}
		</div>
	);
};

const Storage = ({ tools }: { tools: Snapshot["tools"] }) => {
	const { data, error } = useLive("settings:storage", async () => {
		const result = await api.maintenance({ type: "storage" });
		if (!result || !("free_gb" in result)) throw Error("Storage details unavailable.");
		return result;
	});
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
	if (!data) return error ? <p>{error}</p> : <Spinner />;
	return (
		<>
			<div className="flex flex-wrap gap-6">
				{[
					[data.used_gb, "Workspace"],
					[data.free_gb, "Free"],
					[data.total_gb, "Drive capacity"],
				].map(([amount, label]) => (
					<div key={label}>
						<b className="block text-lg">{amount} GB</b>
						<span className="text-xs text-dim">{label}</span>
					</div>
				))}
			</div>
			<p className="rounded-lg bg-muted p-3 text-sm break-all">{data.path}</p>
			{data.full && (
				<p className="text-bad">
					Free at least {data.min_free_gb} GB on this drive to continue.
				</p>
			)}
			{data.fixed ? (
				<p className="text-sm text-dim">
					CUTSY_DATA sets the workspace folder for this session.
				</p>
			) : data.pending ? (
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
					disabled={busy || data.fixed || !!data.pending}
					onClick={() => handleRequest({ type: "storageChoose", move })}
				>
					Choose folder
				</Button>
				<Button disabled={busy} onClick={handleCleanup}>
					Clean up
				</Button>
			</div>
			<h3 className="mt-2 font-semibold">Video tools</h3>
			<Tools tools={tools} speech={false} />
		</>
	);
};

const Updates = () => {
	const { data, error, loading } = useLive("settings:updates", async () => {
		const result = await api.maintenance({ type: "updates" });
		if (!result || !("state" in result)) throw Error("Update status unavailable.");
		return result.state;
	});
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
	if (!data) return error ? <p>{error}</p> : <Spinner />;
	return (
		<>
			<p>Installed version · {version}</p>
			<p className="text-dim">
				{data.why ||
					data.error ||
					(data.doing
						? data.doing + " · " + data.percent + "%"
						: data.version
							? "Available version · " + data.version
							: "No newer version found.")}
			</p>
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
					{loading ? "Checking…" : "Check for updates"}
				</Button>
				{data.can && data.version && (
					<Button disabled={busy} onClick={handleInstall}>
						Install update
					</Button>
				)}
			</div>
		</>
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
	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-3">
				Color theme
				<Segmented
					label="Color theme"
					value={String(settings.theme ?? "system")}
					items={[
						{ value: "system", label: "Follow macOS" },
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
				<div className="grid gap-2">
					<div className="flex justify-between">
						Translucency <span>{value}%</span>
					</div>
					<Range
						label="Translucency"
						min={0}
						max={100}
						value={value}
						onChange={handleTranslucency}
						onCommit={async (translucency) => {
							if (!(await handleSave({ translucency })).ok)
								handleTranslucency(Number(settings.translucency ?? DEFAULT_TRANSLUCENCY));
						}}
					/>
				</div>
			)}
		</>
	);
};

export const Settings = ({ data }: { data: Snapshot }) => {
	const route = useRoute();
	const [tab, label] = sections.find(([id]) => id === route.tab) ?? sections[0];
	return (
		<div className="mx-auto grid max-w-5xl items-start gap-6 p-6 lg:grid-cols-[215px_1fr]">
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
						className={cx(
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
				{tab === "apps" && (
					<>
						<p className="text-dim">
							Account linking, posting and scheduling are unavailable in this local
							version. Download your clips to share them manually.
						</p>
						{["YouTube", "TikTok", "Instagram"].map((name) => (
							<div
								key={name}
								className="flex items-center justify-between border-t border-line pt-4"
							>
								{name}
								<Button disabled>Connect</Button>
							</div>
						))}
					</>
				)}
				{tab === "speech" && <Tools tools={data.tools} speech />}
				{tab === "storage" && <Storage tools={data.tools} />}
				{tab === "updates" && <Updates />}
				{tab === "appearance" && <Appearance settings={data.settings} />}
				{tab === "app" && (
					<>
						<div>
							<h3 className="font-semibold">Cutsy for macOS</h3>
							<p className="text-dim">Version {version} · GPL-3.0-only</p>
						</div>
						<p>Press ⌘P to open commands, ⌘I to add a video or ⌘Q to quit Cutsy.</p>
						<div className="flex gap-2">
							<Button onClick={() => navigate({ view: "updates" })}>What's new</Button>
							<Button onClick={() => navigate({ view: "ai" })}>AI settings</Button>
						</div>
						<a
							className="underline"
							href="https://github.com/ardzero/cutsy"
							target="_blank"
							rel="noreferrer"
						>
							Source code
						</a>
					</>
				)}
			</Card>
		</div>
	);
};
