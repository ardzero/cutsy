import { useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { useLive, invalidateResources } from "../../lib/resource";
import {
	errorText,
	navigate,
	refreshSnapshot,
	useSnapshot,
	toast,
} from "../../lib/store";
import { askOptions } from "../../ui/dialog";
import {
	Avatar,
	Button,
	Card,
	DisabledNote,
	Icon,
	IconButton,
	Pill,
	Select,
	TextArea,
	TextInput,
	Toggle,
} from "../../ui/kit";
import { Picker } from "../../ui/Picker";
import { StyleMini } from "../../app/StyleMini";
import { allTemplates, useTemplateCatalog } from "../../app/templates";
import { PLATFORM_NAMES, formatCount, type CreatorRow } from "../../app/data";
import { useCreatorPicture } from "../../app/CreatorAvatar";
import { updateCreator } from "./ClipsTab";

const PLATFORMS = [
	{ key: "youtube", hint: "youtube.com/@name" },
	{ key: "twitch", hint: "twitch.tv/name" },
	{ key: "kick", hint: "kick.com/name" },
] as const;

const Section = ({
	title,
	help,
	children,
}: {
	title: string;
	help?: string;
	children: ReactNode;
}) => (
	<Card className="grid gap-4 p-5">
		<div>
			<h2 className="text-[15px] font-semibold">{title}</h2>
			{help && <p className="mt-1 max-w-2xl text-xs text-dim">{help}</p>}
		</div>
		{children}
	</Card>
);

const Field = ({
	label,
	help,
	wide,
	children,
}: {
	label: string;
	help?: string;
	wide?: boolean;
	children: ReactNode;
}) => (
	<label
		className={
			wide ? "grid content-start gap-1.5 md:col-span-2" : "grid content-start gap-1.5"
		}
	>
		<span className="text-[13px] font-medium">{label}</span>
		{children}
		{help && <small className="text-xs text-dim">{help}</small>}
	</label>
);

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
	const [draft, setDraft] = useState("");
	const name = PLATFORM_NAMES[platform] ?? platform;
	const handleConnect = async () => {
		if (!draft.trim()) return;
		const ok = await updateCreator(creator.id, {
			channels: { ...creator.channels, [platform]: draft.trim() },
			...(creator.channel ? {} : { channel: draft.trim() }),
		});
		if (ok) setDraft("");
	};
	const handleRemove = () => {
		const channels = { ...creator.channels };
		delete channels[platform];
		const channel =
			creator.channel === url ? (Object.values(channels)[0] ?? "") : creator.channel;
		void updateCreator(creator.id, { channels, channel });
	};
	if (!url)
		return (
			<div className="flex items-center gap-3 rounded-xl border border-line p-2 pl-3">
				<span className="w-16 text-xs font-semibold text-dim">{name}</span>
				<input
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => event.key === "Enter" && void handleConnect()}
					placeholder={hint}
					aria-label={`${name} channel link`}
					className="h-8 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
				/>
				<Button size="sm" disabled={!draft.trim()} onClick={handleConnect}>
					Add
				</Button>
			</div>
		);
	const known = profile && profile.channel === url;
	return (
		<div className="flex items-center gap-3 rounded-xl border border-line p-2 pl-3">
			<span className="w-16 text-xs font-semibold text-dim">{name}</span>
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
					{[name, known ? profile.followers : "Looking it up"].filter(Boolean).join(", ")}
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
		</div>
	);
};

type Picture = { type: string; data: string } | null;
type Box = { x: number; y: number; w: number; h: number } | null;

/* The streamer's camera inside their stream, found from a frame of a past clip. */
const CamCard = ({ creator }: { creator: CreatorRow }) => {
	const [busy, setBusy] = useState(false);
	const sourceId = useSnapshot()?.jobs.find(
		(job) =>
			job.kind !== "render" &&
			job.options.creatorId === creator.id &&
			job.state === "succeeded",
	)?.id;
	const frameKey = `cam-frame:${creator.id}:${sourceId ?? "live"}`;
	const frame = useLive(frameKey, async () => {
		const picture = (await api.creator({
			action: "cameraFrame",
			id: creator.id,
		})) as Picture;
		return picture ? `data:${picture.type};base64,${picture.data}` : "";
	}).data;
	const box = creator.cam as Box;
	const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
	const handleFind = async () => {
		setBusy(true);
		try {
			const result = (await api.creator({ action: "cameraFind", id: creator.id })) as {
				found: boolean;
			};
			invalidateResources(frameKey);
			invalidateResources("snapshot:");
			toast(
				result.found ? "Found their camera" : "No separate camera in their stream",
				"ok",
			);
		} catch (error) {
			toast(errorText(error), "error");
		}
		setBusy(false);
	};
	const handleNone = () =>
		void updateCreator(creator.id, { cam: null, cam_none: true, cam_auto: false });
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
							left: percent(box.x),
							top: percent(box.y),
							width: percent(box.w),
							height: percent(box.h),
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
						<Button size="sm" variant="ghost" onClick={handleNone}>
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
			const value = creator[key];
			if (key === "template") return [key, String(value || fallbackTemplate)];
			if (key === "captions") return [key, value !== false];
			if (key === "auto_watch") return [key, Boolean(value)];
			return [key, (value as string | number | undefined) ?? ""];
		}),
	) as Values;

const options = (entries: Record<string, string>) =>
	Object.entries(entries).map(([value, label]) => ({ value, label }));

const costHint = (every: number) =>
	`About ${Math.round((60 / (every || 1)) * 2)} AI calls per live hour at most. Each check covers everything since the last one, so slower checks don't miss moments; they find them later.`;

export const SetupTab = ({ creator }: { creator: CreatorRow }) => {
	const catalog = useTemplateCatalog().data;
	const templates = allTemplates(catalog);
	const saved = valuesOf(creator, catalog?.default ?? "");
	const [values, setValues] = useState<Values>(saved);
	const [busy, setBusy] = useState(false);
	const dirty = FIELDS.some((key) => String(values[key]) !== String(saved[key]));
	const set = (key: Key) => (value: string | number | boolean) =>
		setValues((current) => ({ ...current, [key]: value }));
	const text = (key: Key) => String(values[key] ?? "");
	const many = Object.keys(creator.channels ?? {}).length > 1;

	const handleSave = async () => {
		setBusy(true);
		const changed = Object.fromEntries(
			FIELDS.filter((key) => String(values[key]) !== String(saved[key])).map((key) => {
				const value = values[key];
				const numeric =
					typeof saved[key] === "number" || /^\d+(\.\d+)?$/.test(String(saved[key]));
				return [key, numeric && typeof value === "string" ? Number(value) : value];
			}),
		);
		if (await updateCreator(creator.id, changed)) toast("Saved", "ok");
		setBusy(false);
	};
	const handleDiscard = () => setValues(saved);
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
		try {
			await api.creator({
				action: "delete",
				id: creator.id,
				keepVideos: answer.checks.keep ?? true,
			});
			await refreshSnapshot();
			invalidateResources("snapshot:");
			navigate({ view: "discover", tab: "mine" });
			toast(`${creator.name} deleted`, "ok");
		} catch (error) {
			toast(errorText(error), "error");
		}
	};

	return (
		<div className="grid gap-4 pb-20">
			<Section title="Their stream">
				<div className="grid gap-2">
					{PLATFORMS.map((item) => (
						<ChannelRow
							key={item.key}
							creator={creator}
							platform={item.key}
							hint={item.hint}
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
					<Field
						label="Language they speak"
						help="Used for live recordings and as the choice for their videos."
					>
						<Select
							label="Language they speak"
							value={text("lang") || "en"}
							onChange={set("lang")}
							options={options({ en: "English", ar: "Arabic" })}
						/>
					</Field>
				</div>
			</Section>
			<Section
				title="How the AI decides"
				help="Two separate AI checks. The words judge reads only what was said. The reaction judge sees only how loud the streamer got and how busy chat was, never the words."
			>
				<div className="grid gap-4 md:grid-cols-2">
					<Field
						label="Check the live stream every"
						help={costHint(Number(values.ai_every_min))}
					>
						<Select
							label="Check the live stream every"
							value={text("ai_every_min")}
							onChange={set("ai_every_min")}
							options={options({
								1: "1 minute",
								2: "2 minutes",
								3: "3 minutes",
								5: "5 minutes",
								10: "10 minutes",
							})}
						/>
					</Field>
					<Field label="A jump means louder or faster chat than usual by">
						<Select
							label="Jump threshold"
							value={text("auto_jump_pct")}
							onChange={set("auto_jump_pct")}
							options={options({
								30: "30% (looks more often)",
								60: "60% (default)",
								100: "100% (twice as busy)",
								200: "200% (only big moments)",
							})}
						/>
					</Field>
					<Field label="Most live clips per hour">
						<TextInput
							type="number"
							min={1}
							max={60}
							value={text("live_per_hour")}
							onChange={(event) => set("live_per_hour")(event.target.value)}
						/>
					</Field>
					<Field label="Make a clip when">
						<Select
							label="Make a clip when"
							value={text("decide_mode")}
							onChange={set("decide_mode")}
							options={options({
								both: "Both judges say yes",
								either: "Both say yes, or the words judge is very sure (90+)",
							})}
						/>
					</Field>
					<Field label="Words judge must score at least">
						<TextInput
							type="number"
							min={0}
							max={100}
							value={text("min_score")}
							onChange={(event) => set("min_score")(event.target.value)}
						/>
					</Field>
					<Field label="Make sure there's a live clip at least every">
						<Select
							label="Make sure there's a live clip at least every"
							value={text("must_clip_min")}
							onChange={set("must_clip_min")}
							options={options({
								0: "Off",
								15: "15 minutes",
								30: "30 minutes",
								60: "1 hour",
								120: "2 hours",
							})}
						/>
					</Field>
					<Field label="Minimum gap between live clips (minutes)">
						<TextInput
							type="number"
							min={0}
							max={60}
							value={text("min_gap_min")}
							onChange={(event) => set("min_gap_min")(event.target.value)}
						/>
					</Field>
					<Field
						label="Always clip the last 30 seconds when someone says"
						help="Separate phrases with commas. Matched on the transcript, so it needs no AI call."
						wide
					>
						<TextInput
							value={text("trigger_words")}
							placeholder="clip that, clip it"
							onChange={(event) => set("trigger_words")(event.target.value)}
						/>
					</Field>
				</div>
			</Section>
			<Section title="Streamer cam">
				<CamCard creator={creator} />
			</Section>
			<Section title="Clips">
				<div className="grid gap-4 md:grid-cols-2">
					<div className="grid gap-1.5">
						<span className="text-[13px] font-medium">Style</span>
						<Picker
							label="Style"
							value={text("template")}
							onChange={set("template")}
							className="w-fit border border-line"
							items={templates.map((item) => ({
								value: item.id,
								label: item.name,
								leading: <StyleMini look={item.look} />,
							}))}
						/>
					</div>
					<Toggle
						label="Generate captions"
						checked={Boolean(values.captions)}
						onChange={set("captions")}
					/>
					<Field
						label="Game"
						help="Left empty, the game is read from the stream's title. Set it for a streamer whose title says nothing: GTA 6, Fortnite, Elden Ring."
					>
						<TextInput
							value={text("game")}
							placeholder="Read from the title"
							onChange={(event) => set("game")(event.target.value)}
						/>
					</Field>
					<Field label="Clips per video">
						<TextInput
							type="number"
							min={1}
							max={20}
							value={text("max_clips")}
							onChange={(event) => set("max_clips")(event.target.value)}
						/>
					</Field>
					<Field label="Shortest clip (seconds)">
						<TextInput
							type="number"
							min={5}
							max={120}
							value={text("min_len")}
							onChange={(event) => set("min_len")(event.target.value)}
						/>
					</Field>
					<Field label="Longest clip (seconds)">
						<TextInput
							type="number"
							min={10}
							max={180}
							value={text("max_len")}
							onChange={(event) => set("max_len")(event.target.value)}
						/>
					</Field>
					<Field
						label="Big text on every clip"
						help="For a campaign that asks for a set line on every clip. It is shown exactly as typed."
						wide
					>
						<TextInput
							maxLength={60}
							value={text("hook_text")}
							placeholder="Left empty, the AI writes a different one for each clip"
							onChange={(event) => set("hook_text")(event.target.value)}
						/>
					</Field>
					<Field
						label="Description for every clip"
						help="Written once, used as the description of every clip of this streamer, exactly as typed."
						wide
					>
						<TextArea
							rows={3}
							maxLength={2000}
							value={text("description_text")}
							placeholder="Left empty, the AI writes a different one for each clip"
							onChange={(event) => set("description_text")(event.target.value)}
						/>
					</Field>
					<Field label="Minutes of live stream to keep">
						<TextInput
							type="number"
							min={5}
							max={120}
							value={text("buffer_min")}
							onChange={(event) => set("buffer_min")(event.target.value)}
						/>
					</Field>
				</div>
			</Section>
			<Section title="Posting">
				<DisabledNote>
					Posting to YouTube, TikTok and Instagram isn't available in this version, so
					accounts and auto-posting can't be set up here yet.
				</DisabledNote>
			</Section>
			<Section
				title="Delete this streamer"
				help={`Removes ${creator.name} and their settings. You choose whether their videos and clips stay.`}
			>
				<div>
					<Button variant="danger" icon="trash" onClick={handleDelete}>
						Delete streamer
					</Button>
				</div>
			</Section>
			{dirty && (
				<div
					role="region"
					aria-label="Unsaved changes"
					className="sticky bottom-4 z-10 flex items-center gap-3 rounded-2xl border border-line-2 bg-panel px-4 py-3 shadow-2xl backdrop-blur-2xl"
				>
					<Icon name="warn" className="size-4" />
					<span className="flex-1 text-[13px] font-medium">You have unsaved changes</span>
					<Button variant="ghost" onClick={handleDiscard}>
						Discard
					</Button>
					<Button variant="primary" icon="check" disabled={busy} onClick={handleSave}>
						Save changes
					</Button>
				</div>
			)}
		</div>
	);
};
