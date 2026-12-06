import { useState } from "react";
import languages from "../../../../assets/reference-caption-languages.json";
import { api } from "../../lib/api";
import { invalidateResources } from "../../lib/resource";
import { act, errorText, toast } from "../../lib/store";
import { cx } from "../../lib/cx";
import { ask } from "../../ui/dialog";
import { Button, Card, Icon, LiveDot, buttonClass } from "../../ui/kit";
import { Picker } from "../../ui/Picker";
import { Stepper } from "../../ui/Stepper";
import { StyleMini } from "../../app/StyleMini";
import { allTemplates, useTemplateCatalog } from "../../app/templates";
import {
	PLATFORM_NAMES,
	formatCount,
	liveOn,
	useCampaignLibrary,
	type CreatorRow,
} from "../../app/data";
import { Composer } from "../composer/Composer";
import { JobList } from "../jobs/JobList";

export const updateCreator = async (id: string, data: Record<string, unknown>) => {
	try {
		await api.creator({ action: "update", id, data });
		invalidateResources("snapshot:");
		return true;
	} catch (error) {
		toast(errorText(error), "error");
		return false;
	}
};

const sinceText = (started: number | null | undefined) => {
	if (!started) return "";
	const minutes = Math.max(1, Math.round((Date.now() / 1000 - started) / 60));
	return minutes < 60
		? `${minutes} min`
		: `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/* While the streamer is live: what they're streaming, and one button to record it.
   The stream itself is not embedded; it opens on the platform. */
const LivePanel = ({ creator }: { creator: CreatorRow }) => {
	const live = liveOn(creator);
	const [busy, setBusy] = useState(false);
	if (!live.length && !creator.live_job) return null;
	const [platform, profile] = live[0] ?? [
		creator.channel.includes("kick") ? "kick" : "twitch",
		undefined,
	];
	const name = PLATFORM_NAMES[platform] ?? "their channel";
	const handleRecord = async () => {
		setBusy(true);
		await act({ type: "startLive", creatorId: creator.id }).catch(() => {});
		setBusy(false);
	};
	const handleStop = async () => {
		if (!creator.live_job) return;
		if (!(await ask("Stop recording?", "Clips made so far are kept.", "Stop", true)))
			return;
		await act({ type: "stopLive", id: creator.live_job }).catch(() => {});
	};
	const stats = [
		profile?.viewers != null ? [formatCount(profile.viewers), "watching"] : null,
		profile?.started ? [sinceText(profile.started), "live for"] : null,
		profile?.followers ? [profile.followers.split(" ")[0], "followers"] : null,
	].filter((item): item is [string, string] => Boolean(item));
	return (
		<Card className="grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_auto]">
			<div className="grid min-w-0 gap-2">
				<span className="flex items-center gap-2 text-xs font-semibold">
					<LiveDot />
					Live on {name}
				</span>
				<h3 className="truncate text-lg font-semibold">{profile?.title || "Live now"}</h3>
				{stats.length > 0 && (
					<div className="flex gap-6">
						{stats.map(([value, label]) => (
							<div key={label} className="grid leading-tight">
								<b className="text-base font-semibold tabular-nums">{value}</b>
								<span className="text-[11px] text-dim">{label}</span>
							</div>
						))}
					</div>
				)}
			</div>
			<div className="grid content-center justify-items-start gap-2 md:justify-items-end">
				<div className="flex flex-wrap gap-2">
					{profile?.channel && (
						<a
							href={profile.channel}
							target="_blank"
							rel="noreferrer"
							className={buttonClass("default", "md")}
						>
							Watch on {name}
							<Icon name="upright" />
						</a>
					)}
					{creator.live_job ? (
						<Button variant="danger" icon="stop" onClick={handleStop}>
							Stop recording
						</Button>
					) : (
						<Button variant="primary" icon="rec" disabled={busy} onClick={handleRecord}>
							Record this stream
						</Button>
					)}
				</div>
				<small className="text-xs text-dim">
					{creator.live_job
						? "Recording now. Clips appear below as they're made."
						: "Cutsy watches it and clips the best moments as they happen."}
				</small>
			</div>
		</Card>
	);
};

const numberOf = (value: unknown, fallback: number) =>
	Number.isFinite(Number(value)) ? Number(value) : fallback;

/* Which campaign, style and caption language new clips use, with their clip settings. */
const CampaignBar = ({ creator }: { creator: CreatorRow }) => {
	const library = useCampaignLibrary().data?.campaigns ?? [];
	const catalog = useTemplateCatalog().data;
	const templates = allTemplates(catalog);
	const current = library.find((entry) => entry.key === creator.campaign_use);
	const rules = { ...creator, ...(current?.rules ?? {}) } as Record<string, unknown>;
	const [open, setOpen] = useState(false);
	const [clips, setClips] = useState(numberOf(rules.max_clips, 6));
	const [shortest, setShortest] = useState(numberOf(rules.min_len, 15));
	const [longest, setLongest] = useState(numberOf(rules.max_len, 60));
	const ready = library.filter((entry) => entry.ready !== false);
	const template = String(creator.template || catalog?.default || "");
	const handleSave = async () => {
		const values = { max_clips: clips, min_len: shortest, max_len: longest };
		try {
			if (current)
				await api.creator({
					action: "editCampaign",
					key: current.key,
					data: { rules: { ...current.rules, ...values } },
				});
			else await api.creator({ action: "update", id: creator.id, data: values });
			invalidateResources("snapshot:");
			toast("Clip settings saved", "ok");
			setOpen(false);
		} catch (error) {
			toast(errorText(error), "error");
		}
	};
	return (
		<Card className="p-2">
			<div className="flex flex-wrap items-center gap-1.5">
				<span className="px-2 text-[13px] text-dim">
					New clips {library.length ? "are for" : "use"}
				</span>
				{library.length > 0 && (
					<>
						<Picker
							label="Campaign for new clips"
							value={current?.key ?? ""}
							onChange={(key) => void updateCreator(creator.id, { campaign_use: key })}
							items={[
								...ready.map((entry) => ({
									value: entry.key,
									label: entry.name,
									leading: <Icon name="money" className="size-4 text-dim" />,
								})),
								{
									value: "",
									label: "No campaign",
									leading: <Icon name="x" className="size-4 text-dim" />,
								},
							]}
						/>
						<span className="text-[13px] text-dim">with</span>
					</>
				)}
				{templates.length > 0 && (
					<Picker
						label="Style"
						value={template}
						onChange={(id) => void updateCreator(creator.id, { template: id })}
						items={templates.map((item) => ({
							value: item.id,
							label: item.name,
							leading: <StyleMini look={item.look} />,
						}))}
					/>
				)}
				<span className="text-[13px] text-dim">in</span>
				<Picker
					label="Caption language"
					value={String(creator.cap_lang || "")}
					onChange={(code) => void updateCreator(creator.id, { cap_lang: code })}
					items={[
						{ value: "", label: "Auto (as spoken)" },
						...Object.entries(languages.CAP_LANGS).map(([value, label]) => ({
							value,
							label,
						})),
					]}
				/>
				<span className="grow" />
				<button
					type="button"
					aria-expanded={open}
					aria-label="Clip settings"
					title="Clip settings"
					onClick={() => setOpen((value) => !value)}
					className={cx(
						"grid size-9 place-items-center rounded-full text-dim hover:bg-muted hover:text-text",
						{ "bg-strong text-text": open },
					)}
				>
					<Icon name="sliders" className="size-4" />
				</button>
			</div>
			{open && (
				<div className="grid gap-3 border-t border-line p-3 md:grid-cols-[1fr_auto] md:items-end">
					<div className="grid grid-cols-3 gap-3">
						<Stepper
							label="How many"
							value={clips}
							onChange={setClips}
							min={1}
							max={20}
						/>
						<Stepper
							label="Shortest"
							value={shortest}
							onChange={setShortest}
							min={5}
							max={120}
							step={5}
							unit="s"
						/>
						<Stepper
							label="Longest"
							value={longest}
							onChange={setLongest}
							min={10}
							max={180}
							step={5}
							unit="s"
						/>
					</div>
					<div className="grid gap-2 md:max-w-60">
						<p className="text-xs text-dim">
							{current
								? `Clip settings are kept on ${current.name}, wherever it's used.`
								: `For all of ${creator.name}'s new clips: recordings, links and uploads.`}
						</p>
						<Button variant="primary" icon="check" onClick={handleSave}>
							Save
						</Button>
					</div>
				</div>
			)}
		</Card>
	);
};

export const ClipsTab = ({ creator }: { creator: CreatorRow }) => (
	<div className="grid gap-5">
		<LivePanel creator={creator} />
		<CampaignBar key={`${creator.id}:${creator.campaign_use}`} creator={creator} />
		<Composer variant="compact" creatorId={creator.id} />
		<JobList creatorId={creator.id} />
	</div>
);
