import {
	useRef,
	useState,
	type ChangeEvent,
	type FocusEvent,
	type FormEvent,
} from "react";
import type { CampaignRecord } from "../../../shared/creators";
import { useCampaignLibrary } from "../../app/data";
import { api } from "../../lib/api";
import { cx } from "../../lib/cx";
import { readBase64 } from "../../lib/import-drafts";
import { navigate, runSafe } from "../../lib/store";
import { Modal, ask } from "../../ui/dialog";
import {
	Button,
	Card,
	DisabledNote,
	Empty,
	FieldRow,
	Icon,
	TextArea,
	TextInput,
	buttonClass,
} from "../../ui/kit";
import { JobList } from "../jobs/JobList";
import { CampaignBadge, EMPTY_USAGE, usd } from "./parts";

const POSITIONS = [
	["tl", "Top left"],
	["tc", "Top"],
	["tr", "Top right"],
	["bl", "Bottom left"],
	["bc", "Bottom"],
	["br", "Bottom right"],
	["full", "Full screen"],
] as const;
const SIZES = [
	["s", "Small"],
	["m", "Medium"],
	["l", "Large"],
] as const;
const RULES = [
	["min_len", "Shortest", "s", 5, 120],
	["max_len", "Longest", "s", 10, 180],
	["max_clips", "Per video", "clips", 1, 20],
	["live_per_hour", "Per hour live", "clips", 1, 60],
	["min_score", "Lowest score", "", 0, 100],
] as const;

const saveCampaign = (key: string, data: Record<string, unknown>) =>
	runSafe(
		() => api.creator({ action: "editCampaign", key, data }),
		undefined,
		"snapshot:",
	);

const needsOf = (entry: CampaignRecord) => {
	const brief = String(entry.brief ?? "").toLowerCase();
	return [
		{
			label: "Logo",
			need: /logo|watermark|brand mark/.test(brief),
			done: Boolean(entry.logo),
		},
		{ label: "Hashtags", need: true, done: entry.hashtags.length > 0 },
		{
			label: "Small text",
			need: /@|link in bio|mention|text on/.test(brief),
			done: Boolean(entry.overlay_text),
		},
	].filter((item) => item.need || item.done);
};

export const CampaignDetailsDialog = ({
	campaign,
	onClose,
}: {
	campaign?: CampaignRecord;
	onClose: () => void;
}) => {
	const [name, setName] = useState(campaign?.name ?? "");
	const [url, setUrl] = useState(String(campaign?.url ?? ""));
	const [rate, setRate] = useState(String(campaign?.rate ?? ""));
	const [brief, setBrief] = useState(String(campaign?.brief ?? ""));
	const [busy, setBusy] = useState(false);
	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		setBusy(true);
		const data = { name: name.trim(), url: url.trim(), rate: Number(rate) || 0, brief };
		const ok = await runSafe(
			async () => {
				if (campaign)
					await api.creator({ action: "editCampaign", key: campaign.key, data });
				else {
					const res = (await api.creator({ action: "addCampaign", data })) as {
						campaign?: { key?: string };
					};
					if (res.campaign?.key) navigate({ view: "campaigns", tab: res.campaign.key });
				}
				return true;
			},
			undefined,
			"snapshot:",
		);
		setBusy(false);
		if (ok) onClose();
	};
	return (
		<Modal
			open
			onOpenChange={(open) => !open && onClose()}
			title={campaign ? "Edit details" : "New campaign"}
			size="md"
		>
			<form onSubmit={handleSubmit} className="grid gap-4">
				<FieldRow label="Name" htmlFor="campaign-name">
					<TextInput
						id="campaign-name"
						required
						// oxlint-disable-next-line jsx-a11y/no-autofocus -- focuses primary input when modal opens
						autoFocus
						value={name}
						onChange={(e) => setName(e.target.value)}
					/>
				</FieldRow>
				<FieldRow label="Link to the campaign" htmlFor="campaign-url">
					<TextInput
						id="campaign-url"
						value={url}
						placeholder="https://"
						onChange={(e) => setUrl(e.target.value)}
					/>
				</FieldRow>
				<FieldRow label="Pay per 1K views (USD)" htmlFor="campaign-rate">
					<TextInput
						id="campaign-rate"
						type="number"
						min={0}
						step={0.01}
						value={rate}
						onChange={(e) => setRate(e.target.value)}
					/>
				</FieldRow>
				<FieldRow
					label="What the brand wants"
					htmlFor="campaign-brief"
					help="Paste the brief. Hashtags in it are added for you."
				>
					<TextArea
						id="campaign-brief"
						rows={5}
						value={brief}
						onChange={(e) => setBrief(e.target.value)}
					/>
				</FieldRow>
				<div className="-mx-6 -mb-5 flex justify-end gap-2 border-t border-line px-6 py-3.5">
					<Button type="button" onClick={onClose}>
						Cancel
					</Button>
					<Button type="submit" variant="primary" disabled={busy || !name.trim()}>
						{campaign ? "Save" : "Add campaign"}
					</Button>
				</div>
			</form>
		</Modal>
	);
};

const Preview = ({ entry }: { entry: CampaignRecord }) => {
	const pos = String(entry.logo_pos || "tl");
	const size = String(entry.logo_size || "m");
	const full = pos === "full";
	return (
		<div className="grid gap-2">
			<div
				// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- composite 9:16 clip layout preview
				role="img"
				aria-label={`Preview of a clip for ${entry.name}`}
				className="relative mx-auto aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-2xl bg-black text-white"
			>
				<div className="absolute inset-x-0 top-[34%] grid h-[32%] place-items-center bg-white/15">
					<Icon name="play_f" className="size-8 opacity-70" />
				</div>
				<div className="absolute inset-x-4 top-[24%] text-center text-[15px] font-extrabold">
					Wait for it
				</div>
				{Boolean(entry.overlay_text) && (
					<div className="absolute inset-x-4 top-[29.5%] text-center text-[10px] font-semibold opacity-90">
						{String(entry.overlay_text)}
					</div>
				)}
				<div className="absolute inset-x-4 top-[75%] text-center text-[15px] font-extrabold">
					Wait for <span className="underline decoration-2 underline-offset-4">it</span>
				</div>
				<div
					className={cx("absolute flex", {
						"inset-0": full,
						"top-[3%]": !full && pos.startsWith("t"),
						"bottom-[15.6%]": !full && pos.startsWith("b"),
						"left-[4%] justify-start": !full && pos.endsWith("l"),
						"right-[4%] justify-end": !full && pos.endsWith("r"),
						"inset-x-0 justify-center": !full && pos.endsWith("c"),
						"h-[3.6%] w-[20%]": !full && size === "s",
						"h-[5.2%] w-[30%]": !full && size === "m",
						"h-[6.8%] w-[39%]": !full && size === "l",
					})}
				>
					{entry.logo ? (
						<CampaignBadge
							campaign={entry}
							className="size-full rounded-md bg-transparent text-xs"
						/>
					) : (
						<span className="grid size-full place-items-center rounded-md border border-dashed border-white/50 text-[9px]">
							Logo
						</span>
					)}
				</div>
			</div>
			<p className="text-center text-xs text-dim">How its clips look</p>
		</div>
	);
};

const Step = ({
	number,
	title,
	sub,
	done,
	children,
}: {
	number: number;
	title: string;
	sub?: string;
	done?: boolean;
	children: React.ReactNode;
}) => (
	<section className="flex gap-4 border-b border-line pb-5 last:border-0">
		<span
			className={cx(
				"grid size-7 flex-none place-items-center rounded-full text-xs font-semibold",
				done ? "bg-fg text-ink" : "bg-strong",
			)}
		>
			{done ? <Icon name="check" className="size-3.5" /> : number}
		</span>
		<div className="grid min-w-0 flex-1 gap-2.5">
			<div>
				<h3 className="text-sm font-semibold">{title}</h3>
				{sub && <p className="text-xs text-dim">{sub}</p>}
			</div>
			{children}
		</div>
	</section>
);

const Chips = ({
	items,
	value,
	onPick,
	disabled,
}: {
	items: readonly (readonly [string, string])[];
	value: string;
	onPick: (v: string) => void;
	disabled?: boolean;
}) => (
	<div className="flex flex-wrap gap-1.5">
		{items.map(([key, label]) => (
			<button
				key={key}
				type="button"
				aria-pressed={value === key}
				disabled={disabled}
				onClick={() => onPick(key)}
				className={cx(
					"h-8 rounded-full border px-3 text-xs font-medium disabled:opacity-45",
					value === key
						? "border-fg bg-fg text-ink"
						: "border-line text-dim hover:bg-muted hover:text-text",
				)}
			>
				{label}
			</button>
		))}
	</div>
);

const SetupSteps = ({ entry }: { entry: CampaignRecord }) => {
	const fileRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const rules = entry.rules as Record<string, unknown>;
	const runBusy = async (task: () => Promise<unknown>) => {
		setBusy(true);
		await runSafe(task, undefined, "snapshot:");
		setBusy(false);
	};
	const handleLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (file)
			await runBusy(async () =>
				api.creator({ action: "logo", key: entry.key, data: await readBase64(file) }),
			);
	};
	const handleTags = (e: FocusEvent<HTMLInputElement>) => {
		const tags = e.target.value
			.split(/[\s,]+/)
			.map((t) => t.replace(/^#+/, ""))
			.filter(Boolean);
		if (tags.join(" ") !== entry.hashtags.join(" "))
			void saveCampaign(entry.key, { hashtags: tags });
	};
	const handleRule =
		(key: string) => (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
			const value = key === "focus" ? e.target.value : Number(e.target.value);
			if (String(value) !== String(rules[key] ?? ""))
				void saveCampaign(entry.key, { rules: { [key]: value } });
		};
	return (
		<div className="grid gap-5">
			<Step number={1} title="What the brand wants">
				<p
					className={cx(
						"rounded-xl border border-line p-3 text-[13px] whitespace-pre-wrap",
						{ "text-dim": !entry.brief },
					)}
				>
					{String(entry.brief || "") ||
						"No brief yet. Press Edit details to paste what the campaign asks for."}
				</p>
			</Step>
			<Step number={2} title="Logo" sub="Shown on every clip." done={Boolean(entry.logo)}>
				<div className="flex flex-wrap items-center gap-3">
					<CampaignBadge campaign={entry} className="size-14 text-lg" />
					<input
						ref={fileRef}
						type="file"
						accept="image/*,video/mp4,video/quicktime,video/webm"
						className="hidden"
						onChange={handleLogoFile}
					/>
					<Button
						size="sm"
						variant={entry.logo ? "default" : "primary"}
						icon="up"
						disabled={busy}
						onClick={() => fileRef.current?.click()}
					>
						{entry.logo ? "Replace" : "Upload logo"}
					</Button>
					{entry.logo ? (
						<Button
							size="sm"
							variant="ghost"
							onClick={() =>
								void runSafe(
									() => api.creator({ action: "logo", key: entry.key, data: null }),
									undefined,
									"snapshot:",
								)
							}
						>
							Remove
						</Button>
					) : entry.id ? (
						<Button
							size="sm"
							variant="ghost"
							disabled={busy}
							onClick={() =>
								void runBusy(() => api.creator({ action: "brandLogo", key: entry.key }))
							}
						>
							Use the brand's picture
						</Button>
					) : null}
				</div>
				{Boolean(entry.logo) && (
					<div className="grid gap-2">
						<span className="text-xs text-dim">Where</span>
						<Chips
							items={POSITIONS}
							value={String(entry.logo_pos || "tl")}
							onPick={(v) => void saveCampaign(entry.key, { logo_pos: v })}
						/>
						<span className="text-xs text-dim">Size</span>
						<Chips
							items={SIZES}
							value={String(entry.logo_size || "m")}
							disabled={entry.logo_pos === "full"}
							onPick={(v) => void saveCampaign(entry.key, { logo_size: v })}
						/>
					</div>
				)}
			</Step>
			<Step
				number={3}
				title="Hashtags"
				sub="Added to every post."
				done={entry.hashtags.length > 0}
			>
				<TextInput
					key={entry.hashtags.join(" ")}
					defaultValue={entry.hashtags.map((t) => `#${t}`).join(" ")}
					placeholder="#brand #ad"
					aria-label="Hashtags"
					onBlur={handleTags}
				/>
			</Step>
			<Step
				number={4}
				title="Small text"
				sub="Optional. A handle or a line under the big text."
				done={Boolean(entry.overlay_text)}
			>
				<TextInput
					key={String(entry.overlay_text ?? "")}
					defaultValue={String(entry.overlay_text ?? "")}
					maxLength={60}
					placeholder="@brand, link in bio"
					aria-label="Small text"
					onBlur={(e) => {
						if (e.target.value !== String(entry.overlay_text ?? ""))
							void saveCampaign(entry.key, { overlay_text: e.target.value });
					}}
				/>
			</Step>
			<Step
				number={5}
				title="Auto-post"
				sub="Optional. Clips made for this campaign post themselves."
			>
				<DisabledNote>Posting from Cutsy isn't available in this version.</DisabledNote>
			</Step>
			<details className="group rounded-xl border border-line">
				<summary className="flex cursor-default items-center gap-2 p-3 text-[13px] font-medium">
					<Icon name="sliders" className="size-4" />
					Clip settings
					<span className="ml-auto text-xs text-dim">
						{String(rules.min_len ?? 15)} to {String(rules.max_len ?? 60)} s, up to{" "}
						{String(rules.max_clips ?? 6)} a video
					</span>
					<Icon
						name="caret"
						className="size-3.5 text-dim transition-transform group-open:rotate-180"
					/>
				</summary>
				<div className="grid gap-3 border-t border-line p-3">
					<div className="grid grid-cols-2 gap-3 md:grid-cols-5">
						{RULES.map(([key, label, unit, min, max]) => (
							<label key={key} className="grid gap-1">
								<span className="text-xs text-dim">
									{label}
									{unit ? ` (${unit})` : ""}
								</span>
								<TextInput
									type="number"
									min={min}
									max={max}
									defaultValue={String(rules[key] ?? "")}
									onBlur={handleRule(key)}
								/>
							</label>
						))}
					</div>
					<label htmlFor="campaign-rule-focus" className="grid gap-1">
						<span className="text-xs text-dim">Look for</span>
						<TextArea
							id="campaign-rule-focus"
							rows={2}
							maxLength={300}
							defaultValue={String(rules.focus ?? "")}
							placeholder="For example: clutch plays and big reactions"
							onBlur={handleRule("focus")}
						/>
					</label>
				</div>
			</details>
		</div>
	);
};

export const CampaignPage = ({ campaignKey }: { campaignKey: string }) => {
	const library = useCampaignLibrary().data;
	const [tab, setTab] = useState<"setup" | "videos">("setup");
	const [editing, setEditing] = useState(false);
	const entry = library?.campaigns.find((item) => item.key === campaignKey);
	if (!library) return null;
	if (!entry)
		return (
			<Empty
				icon="money"
				title="That campaign isn't in your campaigns any more"
				action={
					<Button onClick={() => navigate({ view: "campaigns", tab: "mine" })}>
						My campaigns
					</Button>
				}
			/>
		);
	const usage = library.usage[entry.key] ?? EMPTY_USAGE;
	const rate = Number(entry.rate) || 0;
	const left = needsOf(entry).filter((item) => !item.done);
	const meta = [
		rate ? `${usd(rate)} per 1K views` : "",
		usage.streamers.length
			? `Used by ${usage.streamers.map((item) => item.name).join(", ")}`
			: "Not used yet",
		`${usage.clips} clips`,
	]
		.filter(Boolean)
		.join(", ");
	const handleRemove = async () => {
		if (
			!(await ask(
				`Remove ${entry.name}?`,
				"It's taken off every streamer that uses it. Videos and clips made for it stay.",
				"Remove",
				true,
			))
		)
			return;
		const ok = await runSafe(
			() => api.creator({ action: "dropCampaign", key: entry.key }),
			`${entry.name} removed from your campaigns.`,
			"snapshot:",
		);
		if (ok !== undefined) navigate({ view: "campaigns", tab: "mine" });
	};
	return (
		<div className="grid gap-4">
			<Card className="flex flex-wrap items-center gap-3 p-4">
				<CampaignBadge campaign={entry} className="size-11 text-base" />
				<div className="grid min-w-0 flex-1">
					<h2 className="truncate text-lg font-semibold">{entry.name}</h2>
					<p className="truncate text-xs text-dim">{meta}</p>
				</div>
				<div className="flex flex-wrap gap-1.5">
					{Boolean(entry.url) && (
						<a
							href={String(entry.url)}
							target="_blank"
							rel="noreferrer"
							className={buttonClass("ghost", "sm")}
						>
							Brief
							<Icon name="upright" />
						</a>
					)}
					{entry.ready !== false && (
						<Button
							size="sm"
							variant="ghost"
							onClick={() => void saveCampaign(entry.key, { ready: false })}
						>
							Turn off
						</Button>
					)}
					<Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
						Edit details
					</Button>
					<Button size="sm" variant="ghost" icon="trash" onClick={handleRemove}>
						Remove
					</Button>
				</div>
			</Card>
			{entry.ready === false && (
				<div className="flex flex-wrap items-center gap-3 rounded-2xl border border-fg p-4">
					<div className="grid flex-1">
						<b className="text-[13px] font-semibold">
							{left.length
								? `Finish setting it up: ${left.map((i) => i.label.toLowerCase()).join(" and ")}`
								: "Everything is in. Turn it on to start using it."}
						</b>
						<span className="text-xs text-dim">
							Until then, no clips are made for it.
						</span>
					</div>
					<Button
						variant="primary"
						icon="check"
						disabled={left.length > 0}
						onClick={() => void saveCampaign(entry.key, { ready: true })}
					>
						Turn it on
					</Button>
				</div>
			)}
			<div role="tablist" aria-label="Campaign sections" className="flex gap-1">
				{(
					[
						["setup", "Setup", "cog"],
						["videos", "Videos", "film"],
					] as const
				).map(([key, label, icon]) => (
					<button
						key={key}
						type="button"
						role="tab"
						aria-selected={tab === key}
						onClick={() => setTab(key)}
						className={cx(
							"flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium",
							tab === key
								? "bg-strong text-text"
								: "text-dim hover:bg-muted hover:text-text",
						)}
					>
						<Icon name={icon} className="size-4" />
						{label}
						{key === "videos" && <span className="text-xs text-dim">{usage.videos}</span>}
					</button>
				))}
			</div>
			{tab === "videos" ? (
				<JobList campaignKey={entry.key} />
			) : (
				<div className="grid gap-6 md:grid-cols-[260px_minmax(0,1fr)]">
					<aside className="md:sticky md:top-4 md:self-start">
						<Preview entry={entry} />
					</aside>
					<Card className="p-5">
						<SetupSteps key={entry.key} entry={entry} />
					</Card>
				</div>
			)}
			{editing && (
				<CampaignDetailsDialog campaign={entry} onClose={() => setEditing(false)} />
			)}
		</div>
	);
};
