import { useState } from "react";
import { useCreatorPicture } from "../../app/CreatorAvatar";
import { PLATFORM_NAMES, formatCount, type CreatorRow } from "../../app/data";
import { StyleMini } from "../../app/StyleMini";
import { allTemplates, useTemplateCatalog } from "../../app/templates";
import { api } from "../../lib/api";
import { invalidateResources, useLive } from "../../lib/resource";
import { navigate, refreshSnapshot, runSafe, toast, useSnapshot } from "../../lib/store";
import { askOptions } from "../../ui/dialog";
import {
	Avatar,
	Button,
	FieldRow,
	FormSection,
	Icon,
	IconButton,
	Pill,
	Select,
	TextArea,
	TextInput,
	Toggle,
} from "../../ui/kit";
import { Picker } from "../../ui/Picker";
import { updateCreator } from "./ClipsTab";

const PLATFORMS = [
	["youtube", "youtube.com/@name"],
	["twitch", "twitch.tv/name"],
	["kick", "kick.com/name"],
] as const;

const channelDrafts = new Map<string, string>();

const ChannelRow = ({
	creator,
	platform,
	hint,
	many,
}: {
	creator: CreatorRow;
	platform: string;
	hint: string;
	many: boolean;
}) => {
	const url = creator.channels?.[platform];
	const profile = creator.profiles?.[platform];
	const picture = useCreatorPicture(creator, platform);
	const draftKey = `${creator.id}:${platform}`;
	const [draft, setDraftState] = useState(() => channelDrafts.get(draftKey) ?? "");
	const setDraft = (next: string) => {
		if (next) channelDrafts.set(draftKey, next);
		else channelDrafts.delete(draftKey);
		setDraftState(next);
	};
	const name = PLATFORM_NAMES[platform] ?? platform;
	const handleConnect = async () => {
		if (!draft.trim()) return;
		if (
			await updateCreator(creator.id, {
				channels: { ...creator.channels, [platform]: draft.trim() },
				...(creator.channel ? {} : { channel: draft.trim() }),
			})
		)
			setDraft("");
	};
	const handleRemove = () => {
		const channels = { ...creator.channels };
		delete channels[platform];
		const channel =
			creator.channel === url ? (Object.values(channels)[0] ?? "") : creator.channel;
		void updateCreator(creator.id, { channels, channel });
	};
	const known = url && profile && profile.channel === url;
	return (
		<div className="flex items-center gap-3 rounded-xl border border-line p-2 pl-3 has-[input:not([type=radio]):focus]:border-fg/60">
			<span className="w-16 text-xs font-semibold text-dim">{name}</span>
			{!url ? (
				<>
					<input
						value={draft}
						onChange={(e) => setDraft(e.target.value)}
						onKeyDown={(e) => e.key === "Enter" && void handleConnect()}
						placeholder={hint}
						aria-label={`${name} channel link`}
						className="h-8 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
					/>
					<Button size="sm" disabled={!draft.trim()} onClick={handleConnect}>
						Add
					</Button>
				</>
			) : (
				<>
					{known && (
						<Avatar
							name={profile.name || creator.name}
							src={picture}
							className="size-8 text-xs"
						/>
					)}
					<div className="grid min-w-0 flex-1">
						<b className="truncate text-[13px] font-medium">
							{known && profile.name ? profile.name : url}
						</b>
						<span className="text-[11px] text-dim">
							{[name, known ? profile.followers : "Looking it up"]
								.filter(Boolean)
								.join(", ")}
						</span>
					</div>
					{known && profile.live_at ? (
						profile.live ? (
							<Pill tone="solid">
								Live{profile.viewers ? `, ${formatCount(profile.viewers)}` : ""}
							</Pill>
						) : (
							<Pill>Offline</Pill>
						)
					) : null}
					{many && (
						<label
							className="flex items-center gap-1.5 text-xs text-dim"
							title="Start recording uses this channel unless another one is live"
						>
							<input
								type="radio"
								name="main-channel"
								checked={creator.channel === url}
								onChange={() => void updateCreator(creator.id, { channel: url })}
							/>
							Record from
						</label>
					)}
					<IconButton
						icon="x"
						label={`Remove ${name} channel`}
						onClick={handleRemove}
						className="size-8"
					/>
				</>
			)}
		</div>
	);
};

const CamCard = ({ creator }: { creator: CreatorRow }) => {
	const [busy, setBusy] = useState(false);
	const sourceId = useSnapshot()?.jobs.find(
		(j) =>
			j.kind !== "render" &&
			j.options.creatorId === creator.id &&
			j.state === "succeeded",
	)?.id;
	const frameKey = `cam-frame:${creator.id}:${sourceId ?? "live"}`;
	const frame = useLive(frameKey, async () => {
		const pic = await api.creator({ action: "cameraFrame", id: creator.id });
		return pic ? `data:${pic.type};base64,${pic.data}` : "";
	}).data;
	const box = creator.cam as { x: number; y: number; w: number; h: number } | null;
	const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
	const handleFind = async () => {
		setBusy(true);
		const res = await runSafe(
			() => api.creator({ action: "cameraFind", id: creator.id }),
			undefined,
			"snapshot:",
		);
		if (res) {
			invalidateResources(frameKey);
			toast(
				res.found ? "Found their camera" : "No separate camera in their stream",
				"ok",
			);
		}
		setBusy(false);
	};
	return (
		<div className="grid gap-4 md:grid-cols-[320px_1fr]">
			<div className="relative aspect-video overflow-hidden rounded-xl bg-strong">
				{frame ? (
					<img src={frame} alt="" className="size-full object-cover" />
				) : (
					<span className="absolute inset-0 grid place-items-center px-6 text-center text-xs text-dim">
						Clip a video or a live stream of {creator.name} first
					</span>
				)}
				{frame && box && (
					<span
						className="absolute grid place-items-start rounded-md border-2 border-white p-1 text-[10px] font-bold text-white shadow-[0_0_0_9999px_rgb(0_0_0/0.35)]"
						style={{
							left: pct(box.x),
							top: pct(box.y),
							width: pct(box.w),
							height: pct(box.h),
						}}
					>
						Cam
					</span>
				)}
			</div>
			<div className="grid content-start gap-3">
				<p className="text-xs text-dim">
					{box
						? `${creator.cam_auto ? "Found by Cutsy. " : ""}Their camera is cut out and placed by styles that have a streamer cam.`
						: creator.cam_none
							? "No separate camera was found in their stream."
							: "Found on its own on the first clip made with a style that has a streamer cam."}
				</p>
				<div className="flex flex-wrap gap-2">
					<Button size="sm" icon="search" disabled={busy || !frame} onClick={handleFind}>
						{box ? "Find it again" : "Find it now"}
					</Button>
					{box && (
						<Button
							size="sm"
							variant="ghost"
							onClick={() =>
								void updateCreator(creator.id, {
									cam: null,
									cam_none: true,
									cam_auto: false,
								})
							}
						>
							No cam
						</Button>
					)}
				</div>
			</div>
		</div>
	);
};

const FIELDS = [
	"auto_watch",
	"lang",
	"ai_every_min",
	"auto_jump_pct",
	"live_per_hour",
	"decide_mode",
	"min_score",
	"must_clip_min",
	"min_gap_min",
	"trigger_words",
	"template",
	"captions",
	"game",
	"min_len",
	"max_len",
	"max_clips",
	"hook_text",
	"description_text",
	"buffer_min",
] as const;
type Key = (typeof FIELDS)[number];
type Values = Record<Key, string | number | boolean>;

const valuesOf = (creator: CreatorRow, fallbackTemplate: string): Values =>
	Object.fromEntries(
		FIELDS.map((key) => {
			const v = creator[key];
			if (key === "template") return [key, String(v || fallbackTemplate)];
			if (key === "captions") return [key, v !== false];
			if (key === "auto_watch") return [key, Boolean(v)];
			return [key, (v as string | number | undefined) ?? ""];
		}),
	) as Values;

const opts = (entries: Record<string, string>) =>
	Object.entries(entries).map(([value, label]) => ({ value, label }));

// Only the fields the user touched, so late-loading defaults never look like edits.
const setupDrafts = new Map<string, Partial<Values>>();

export const SetupTab = ({ creator }: { creator: CreatorRow }) => {
	const catalog = useTemplateCatalog().data;
	const templates = allTemplates(catalog);
	const saved = valuesOf(creator, catalog?.default ?? "");
	const [edits, setEdits] = useState<Partial<Values>>(
		() => setupDrafts.get(creator.id) ?? {},
	);
	const values: Values = { ...saved, ...edits };
	const [busy, setBusy] = useState(false);
	const dirty = FIELDS.some((k) => String(values[k]) !== String(saved[k]));
	const set = (k: Key) => (v: string | number | boolean) =>
		setEdits((cur) => {
			const next = { ...cur, [k]: v };
			setupDrafts.set(creator.id, next);
			return next;
		});
	const text = (k: Key) => String(values[k] ?? "");
	const many = Object.keys(creator.channels ?? {}).length > 1;
	const numField = (k: Key, label: string, min: number, max: number) => (
		<FieldRow label={label}>
			<TextInput
				type="number"
				min={min}
				max={max}
				value={text(k)}
				onChange={(e) => set(k)(e.target.value)}
			/>
		</FieldRow>
	);
	const selField = (
		k: Key,
		label: string,
		choices: Record<string, string>,
		help?: string,
		fallback = "",
	) => (
		<FieldRow label={label} help={help}>
			<Select
				label={label}
				value={text(k) || fallback}
				onChange={set(k)}
				options={opts(choices)}
			/>
		</FieldRow>
	);
	const handleSave = async () => {
		setBusy(true);
		const changed = Object.fromEntries(
			FIELDS.filter((k) => String(values[k]) !== String(saved[k])).map((k) => {
				const v = values[k];
				const numeric =
					typeof saved[k] === "number" || /^\d+(\.\d+)?$/.test(String(saved[k]));
				return [k, numeric && typeof v === "string" ? Number(v) : v];
			}),
		);
		if (await updateCreator(creator.id, changed)) {
			setupDrafts.delete(creator.id);
			toast("Saved", "ok");
		}
		setBusy(false);
	};
	const handleDelete = async () => {
		const answer = await askOptions({
			title: `Delete ${creator.name}?`,
			text: "Removes this streamer and their settings. This cannot be undone.",
			ok: "Delete streamer",
			danger: true,
			checks: [
				{ id: "keep", label: "Keep their videos and clips in All videos", checked: true },
			],
		});
		if (!answer.ok) return;
		const ok = await runSafe(
			async () => {
				await api.creator({
					action: "delete",
					id: creator.id,
					keepVideos: answer.checks.keep ?? true,
				});
				await refreshSnapshot();
				return true;
			},
			`${creator.name} deleted`,
			"snapshot:",
		);
		if (ok) {
			setupDrafts.delete(creator.id);
			navigate({ view: "discover", tab: "mine" });
		}
	};
	const every = Number(values.ai_every_min) || 1;
	return (
		<div className="grid gap-4 pb-20">
			<FormSection title="Their stream">
				<div className="grid gap-2">
					{PLATFORMS.map(([key, hint]) => (
						<ChannelRow
							key={key}
							creator={creator}
							platform={key}
							hint={hint}
							many={many}
						/>
					))}
				</div>
				<div className="grid gap-4 md:grid-cols-2">
					<div className="md:col-span-2">
						<Toggle
							label="Record automatically when they go live"
							help="Checks straight away, then every two minutes."
							checked={Boolean(values.auto_watch)}
							onChange={set("auto_watch")}
						/>
					</div>
					{selField(
						"lang",
						"Language they speak",
						{ en: "English", ar: "Arabic" },
						"Used for live recordings and as the choice for their videos.",
						"en",
					)}
				</div>
			</FormSection>
			<FormSection
				title="How the AI decides"
				help="Two separate AI checks. The words judge reads only what was said. The reaction judge sees only how loud the streamer got and how busy chat was, never the words."
			>
				<div className="grid gap-4 md:grid-cols-2">
					{selField(
						"ai_every_min",
						"Check the live stream every",
						{
							1: "1 minute",
							2: "2 minutes",
							3: "3 minutes",
							5: "5 minutes",
							10: "10 minutes",
						},
						`About ${Math.round((60 / every) * 2)} AI calls per live hour at most. Each check covers everything since the last one, so slower checks don't miss moments; they find them later.`,
					)}
					{selField("auto_jump_pct", "A jump means louder or faster chat than usual by", {
						30: "30% (looks more often)",
						60: "60% (default)",
						100: "100% (twice as busy)",
						200: "200% (only big moments)",
					})}
					{numField("live_per_hour", "Most live clips per hour", 1, 60)}
					{selField("decide_mode", "Make a clip when", {
						both: "Both judges say yes",
						either: "Both say yes, or the words judge is very sure (90+)",
					})}
					{numField("min_score", "Words judge must score at least", 0, 100)}
					{selField("must_clip_min", "Make sure there's a live clip at least every", {
						0: "Off",
						15: "15 minutes",
						30: "30 minutes",
						60: "1 hour",
						120: "2 hours",
					})}
					{numField("min_gap_min", "Minimum gap between live clips (minutes)", 0, 60)}
					<FieldRow
						label="Always clip the last 30 seconds when someone says"
						help="Separate phrases with commas. Matched on the transcript, so it needs no AI call."
						className="md:col-span-2"
					>
						<TextInput
							value={text("trigger_words")}
							placeholder="clip that, clip it"
							onChange={(e) => set("trigger_words")(e.target.value)}
						/>
					</FieldRow>
				</div>
			</FormSection>
			<FormSection title="Streamer cam">
				<CamCard creator={creator} />
			</FormSection>
			<FormSection title="Clips">
				<div className="grid gap-4 md:grid-cols-2">
					<FieldRow label="Style">
						<Picker
							label="Style"
							value={text("template")}
							onChange={set("template")}
							className="w-fit border border-line"
							items={templates.map((t) => ({
								value: t.id,
								label: t.name,
								leading: <StyleMini look={t.look} />,
							}))}
						/>
					</FieldRow>
					<Toggle
						label="Generate captions"
						checked={Boolean(values.captions)}
						onChange={set("captions")}
					/>
					<FieldRow
						label="Game"
						help="Left empty, the game is read from the stream's title. Set it for a streamer whose title says nothing: GTA 6, Fortnite, Elden Ring."
					>
						<TextInput
							value={text("game")}
							placeholder="Read from the title"
							onChange={(e) => set("game")(e.target.value)}
						/>
					</FieldRow>
					{numField("max_clips", "Clips per video", 1, 20)}
					{numField("min_len", "Shortest clip (seconds)", 5, 120)}
					{numField("max_len", "Longest clip (seconds)", 10, 180)}
					<FieldRow
						label="Big text on every clip"
						help="For a campaign that asks for a set line on every clip. It is shown exactly as typed."
						className="md:col-span-2"
					>
						<TextInput
							value={text("hook_text")}
							placeholder="Left empty, the AI writes a different one for each clip"
							maxLength={60}
							onChange={(e) => set("hook_text")(e.target.value)}
						/>
					</FieldRow>
					<FieldRow
						label="Description for every clip"
						help="Written once, used as the description of every clip of this streamer, exactly as typed."
						className="md:col-span-2"
					>
						<TextArea
							rows={3}
							maxLength={2000}
							value={text("description_text")}
							placeholder="Left empty, the AI writes a different one for each clip"
							onChange={(e) => set("description_text")(e.target.value)}
						/>
					</FieldRow>
					{numField("buffer_min", "Minutes of live stream to keep", 5, 120)}
				</div>
			</FormSection>
			<FormSection
				title="Delete this streamer"
				help={`Removes ${creator.name} and their settings. You choose whether their videos and clips stay.`}
			>
				<div>
					<Button variant="danger" icon="trash" onClick={handleDelete}>
						Delete streamer
					</Button>
				</div>
			</FormSection>
			{dirty && (
				<section
					aria-label="Unsaved changes"
					className="sticky bottom-4 z-10 flex items-center gap-3 rounded-2xl border border-line-2 bg-panel px-4 py-3 shadow-2xl backdrop-blur-2xl"
				>
					<Icon name="warn" className="size-4" />
					<span className="flex-1 text-[13px] font-medium">You have unsaved changes</span>
					<Button
						variant="ghost"
						onClick={() => {
							setupDrafts.delete(creator.id);
							setEdits({});
						}}
					>
						Discard
					</Button>
					<Button variant="primary" icon="check" disabled={busy} onClick={handleSave}>
						Save changes
					</Button>
				</section>
			)}
		</div>
	);
};
