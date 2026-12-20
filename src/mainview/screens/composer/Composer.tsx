import { Input } from "@ui-sdk/react/input";
import { useState, type DragEvent, type FormEvent } from "react";
import { optionsSchema, type ImportOptions } from "../../../shared/model";
import { CAP_LANGS } from "../../../shared/templates";
import { CreatorAvatar } from "../../app/CreatorAvatar";
import { useCampaignLibrary, useCreators } from "../../app/data";
import { formatLength, formatSize } from "../../app/format";
import { StyleMini } from "../../app/StyleMini";
import { allTemplates, useTemplateCatalog } from "../../app/templates";
import { cx } from "../../lib/cx";
import { useImportDraft } from "../../lib/import-drafts";
import { act, errorText, toast, useSnapshot } from "../../lib/store";
import {
	Avatar,
	Button,
	Icon,
	IconButton,
	Segmented,
	Select,
	Spinner,
	TextArea,
	TextInput,
	inputClass,
} from "../../ui/kit";
import { Picker } from "../../ui/Picker";
import { Stepper } from "../../ui/Stepper";

type Values = {
	language: "en" | "ar";
	captionLanguage: string;
	count: number;
	minimum: number;
	maximum: number;
	hook: string;
	description: string;
	captions: boolean;
	from: string;
	to: string;
};
const DEFAULTS: Values = {
	language: "en",
	captionLanguage: "auto",
	count: 6,
	minimum: 15,
	maximum: 60,
	hook: "",
	description: "",
	captions: true,
	from: "",
	to: "",
};
const CAPTION_LANGUAGE_OPTIONS = [
	{ value: "auto", label: "Auto (as spoken)" },
	...Object.entries(CAP_LANGS).map(([value, label]) => ({ value, label })),
];

const OptionsPanel = ({
	values,
	set,
	arabicReady,
}: {
	values: Values;
	set: <K extends keyof Values>(key: K, value: Values[K]) => void;
	arabicReady: boolean;
}) => (
	<div className="grid gap-5 border-t border-line px-4 pt-4 pb-4 sm:grid-cols-2">
		<div className="grid gap-1.5 sm:col-span-2">
			<span className="text-[13px] font-medium">Spoken language</span>
			<Segmented
				label="Spoken language"
				value={values.language}
				onChange={(v) => set("language", v)}
				items={[
					{ value: "en", label: "English" },
					{
						value: "ar",
						label: `Arabic · العربية${arabicReady ? "" : " (adds 107 MB once)"}`,
					},
				]}
			/>
		</div>
		<div className="grid gap-1.5 sm:col-span-2">
			<span className="text-[13px] font-medium">Clips</span>
			<div className="grid grid-cols-3 gap-3">
				<Stepper
					label="How many"
					value={values.count}
					onChange={(v) => set("count", v)}
					min={1}
					max={20}
				/>
				<Stepper
					label="Shortest"
					unit="s"
					value={values.minimum}
					onChange={(v) => set("minimum", v)}
					min={5}
					max={120}
					step={5}
				/>
				<Stepper
					label="Longest"
					unit="s"
					value={values.maximum}
					onChange={(v) => set("maximum", v)}
					min={10}
					max={180}
					step={5}
				/>
			</div>
		</div>
		<label htmlFor="composer-hook" className="grid gap-1.5 sm:col-span-2">
			<span className="text-[13px] font-medium">
				Big text on every clip <span className="font-normal text-dim">(optional)</span>
			</span>
			<TextInput
				id="composer-hook"
				value={values.hook}
				onValueChange={(v) => set("hook", v)}
				maxLength={60}
				autoComplete="off"
				placeholder="Left empty, the AI writes a different one for each clip"
			/>
		</label>
		<label className="grid gap-1.5 sm:col-span-2">
			<span className="text-[13px] font-medium">
				Description for every clip{" "}
				<span className="font-normal text-dim">(optional)</span>
			</span>
			<TextArea
				value={values.description}
				onValueChange={(v) => set("description", v)}
				rows={3}
				maxLength={2000}
				placeholder="Left empty, the AI writes a different one for each clip. Write it once here and it is the description of every clip, exactly as typed."
			/>
		</label>
		<div className="grid content-start gap-1.5">
			<span className="text-[13px] font-medium">Captions</span>
			<label className="flex h-10 items-center gap-2.5 text-sm">
				<input
					type="checkbox"
					className="size-4 accent-current"
					checked={values.captions}
					onChange={(e) => set("captions", e.target.checked)}
				/>
				Generate captions
			</label>
		</div>
		<div className="grid content-start gap-1.5">
			<span className="text-[13px] font-medium">Part of the video</span>
			<div className="flex items-center gap-2 text-xs text-dim">
				<label className="flex items-center gap-1.5">
					From
					<input
						type="number"
						min={0}
						step="any"
						value={values.from}
						onChange={(e) => set("from", e.target.value)}
						placeholder="start"
						aria-label="From minute"
						className={cx(inputClass, "w-20 text-center")}
					/>
					min
				</label>
				<Icon name="arrowr" className="size-3.5" />
				<label className="flex items-center gap-1.5">
					To
					<input
						type="number"
						min={0}
						step="any"
						value={values.to}
						onChange={(e) => set("to", e.target.value)}
						placeholder="end"
						aria-label="Up to minute"
						className={cx(inputClass, "w-20 text-center")}
					/>
					min
				</label>
			</div>
		</div>
		<div className="grid gap-1.5 sm:col-span-2">
			<span className="text-[13px] font-medium">Caption language</span>
			<Select
				label="Caption language"
				value={values.captionLanguage}
				onChange={(v) => set("captionLanguage", v)}
				options={CAPTION_LANGUAGE_OPTIONS}
			/>
		</div>
	</div>
);

const AttachmentRow = ({
	thumb,
	length,
	title,
	sub,
	onRemove,
	disabled,
}: {
	thumb?: string;
	length?: string;
	title: string;
	sub: string;
	onRemove: () => void;
	disabled?: boolean;
}) => (
	<div className="flex animate-rise items-center gap-3 rounded-xl bg-muted p-2">
		<div className="relative grid h-11 w-[78px] flex-none place-items-center overflow-hidden rounded-lg bg-strong">
			{thumb ? (
				<img src={thumb} alt="" className="size-full object-cover" />
			) : (
				<Icon name="film" className="size-5 text-dim" />
			)}
			{length && (
				<span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white">
					{length}
				</span>
			)}
		</div>
		<div className="grid min-w-0 flex-1">
			<b className="truncate text-[13px] font-semibold" title={title}>
				{title}
			</b>
			<span className="truncate text-xs text-dim">{sub}</span>
		</div>
		<span className="inline-flex items-center gap-1 text-xs font-medium text-dim">
			<Icon name="check" className="size-3.5" />
			Ready
		</span>
		{!disabled && (
			<IconButton
				icon="x"
				label={`Remove ${title}`}
				onClick={onRemove}
				className="size-8"
			/>
		)}
	</div>
);

export const Composer = ({
	variant,
	creatorId,
}: {
	variant: "hero" | "compact";
	creatorId?: string;
}) => {
	const data = useSnapshot();
	const creators = useCreators().data ?? [];
	const catalog = useTemplateCatalog().data;
	const campaigns = (useCampaignLibrary().data?.campaigns ?? []).filter(
		(c) => c.ready !== false,
	);
	const importer = useImportDraft(creatorId ? `creator:${creatorId}` : variant, act);
	const { draft } = importer;

	const [edited, setEdited] = useState<Partial<Values>>({});
	const [creator, setCreator] = useState("");
	const [template, setTemplate] = useState("");
	const [campaignChoice, setCampaign] = useState<string>();
	const [optionsOpen, setOptionsOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [dragging, setDragging] = useState(false);

	const picked = creators.find((c) => c.id === creator);
	const inheritedCampaign = campaigns.find((c) => c.key === picked?.campaign_use);
	const campaign = campaignChoice ?? inheritedCampaign?.key ?? "";
	const defaults: Record<string, unknown> = {
		...picked,
		...campaigns.find((c) => c.key === campaign)?.rules,
	};
	const values: Values = {
		...DEFAULTS,
		language: defaults.lang === "ar" ? "ar" : "en",
		captionLanguage: String(defaults.cap_lang || "auto"),
		count: Number(defaults.max_clips ?? DEFAULTS.count),
		minimum: Number(defaults.min_len ?? DEFAULTS.minimum),
		maximum: Number(defaults.max_len ?? DEFAULTS.maximum),
		hook: String(defaults.hook_text ?? ""),
		description: String(defaults.description_text ?? ""),
		captions: defaults.captions !== false,
		...edited,
	};
	const set = <K extends keyof Values>(key: K, value: Values[K]) =>
		setEdited((cur) => ({ ...cur, [key]: value }));
	const templates = allTemplates(catalog);
	const inheritedTemplate = templates.find((t) => t.id === picked?.template);
	const defaultTemplate =
		inheritedTemplate ?? templates.find((t) => t.id === catalog?.default);
	const chosenTemplate = templates.find((t) => t.id === template) ?? defaultTemplate;
	const ready = draft.files.length + draft.links.filter((l) => l.state === "ok").length;
	const used = draft.files.length + draft.links.filter((l) => l.state !== "bad").length;

	const buildOptions = (): ImportOptions => {
		if (creatorId) return { creatorId };
		if (values.minimum > values.maximum) throw Error("Shortest cannot exceed Longest.");
		const parsed = optionsSchema.parse({
			language: values.language,
			captionLanguage: values.captionLanguage,
			minLength: values.minimum,
			maxLength: values.maximum,
			maxClips: values.count,
			hookText: values.hook,
			descriptionText: values.description,
			captions: values.captions,
			rangeStart: values.from.trim() ? Number(values.from) * 60 : null,
			rangeEnd: values.to.trim() ? Number(values.to) * 60 : null,
			creatorId: creator || null,
			campaignId: campaign || null,
			templateId: template || null,
		});
		if (creator || campaign) {
			const { creatorId: cid, campaignId, templateId, rangeStart, rangeEnd } = parsed;
			return {
				creatorId: cid,
				...(campaignChoice !== undefined && { campaignId }),
				templateId,
				rangeStart,
				rangeEnd,
				...("language" in edited && { language: parsed.language }),
				...("captionLanguage" in edited && { captionLanguage: parsed.captionLanguage }),
				...("count" in edited && { maxClips: parsed.maxClips }),
				...("minimum" in edited && { minLength: parsed.minLength }),
				...("maximum" in edited && { maxLength: parsed.maxLength }),
				...("hook" in edited && { hookText: parsed.hookText }),
				...("description" in edited && { descriptionText: parsed.descriptionText }),
				...("captions" in edited && {
					captions: parsed.captions,
					style: { captions: parsed.captions },
				}),
			};
		}
		return { ...parsed, style: { ...parsed.style, captions: values.captions } };
	};

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		if (busy) return;
		setBusy(true);
		try {
			await importer.submit(buildOptions());
			toast(ready > 1 ? `Making clips from ${ready} videos` : "Making clips", "ok");
		} catch (err) {
			toast(`Couldn't start: ${errorText(err)}`, "error");
		} finally {
			setBusy(false);
		}
	};
	const handleUpload = () =>
		void importer.chooseFiles().catch((e) => toast(errorText(e), "error"));
	const handleDragOver = (e: DragEvent<HTMLFormElement>) => {
		if (!e.dataTransfer.types.includes("Files")) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = "copy";
		setDragging(true);
	};
	const handleDrop = (e: DragEvent<HTMLFormElement>) => {
		if (!e.dataTransfer.files.length) return;
		e.preventDefault();
		setDragging(false);
		void importer
			.dropFiles(Array.from(e.dataTransfer.files))
			.catch((err) => toast(errorText(err), "error"));
	};
	const hero = variant === "hero";
	return (
		// oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- drag-and-drop file upload zone on form
		<form
			onSubmit={handleSubmit}
			onDragOver={handleDragOver}
			onDragLeave={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
			}}
			onDrop={handleDrop}
			aria-label="Add videos"
			className={cx(
				"mx-auto w-full overflow-hidden rounded-2xl border border-line-2 bg-muted text-left shadow-[0_1px_0_var(--line)] backdrop-blur-xl transition-colors focus-within:border-fg/40",
				{ "ring-2 ring-fg": dragging, "max-w-[820px]": hero, "mb-6": !hero },
			)}
		>
			<div className={cx("flex items-center gap-3 px-4", hero ? "h-16" : "h-13")}>
				<Icon name="link" className="size-[18px] text-dim" />
				<Input
					data-composer-link
					aria-label="Video link"
					autoComplete="off"
					value={draft.input}
					onChange={(e) => importer.setInput(e.target.value)}
					onPaste={(e) => {
						const text = e.clipboardData.getData("text");
						if (!text) return;
						e.preventDefault();
						importer.setInput(text);
					}}
					placeholder={
						used ? "Paste another link" : "Paste a YouTube, Twitch or Kick video link"
					}
					className={cx(
						"h-full min-w-0 flex-1 border-0 bg-transparent p-0 shadow-none outline-none placeholder:text-faint",
						hero ? "text-base" : "text-sm",
					)}
				/>
			</div>
			{(draft.note || draft.links.length > 0 || draft.files.length > 0) && (
				<div className="grid gap-1.5 px-3 pb-2" aria-label="Videos to clip">
					{draft.note && (
						<output className="flex items-center gap-2.5 rounded-xl bg-muted px-3 py-2.5 text-[13px]">
							<Icon name="warn" className="size-4" />
							{draft.note}
						</output>
					)}
					{draft.links.map((link) =>
						link.state === "wait" ? (
							<div
								key={link.id}
								className="flex items-center gap-3 rounded-xl bg-muted p-2"
								aria-label="Checking link"
							>
								<div className="h-11 w-[78px] animate-shimmer rounded-lg bg-strong" />
								<div className="grid flex-1 gap-1.5">
									<span className="h-3 w-3/5 animate-shimmer rounded bg-strong" />
									<span className="h-3 w-1/3 animate-shimmer rounded bg-strong" />
								</div>
								{!busy && (
									<IconButton
										icon="x"
										label="Remove link"
										onClick={() => importer.removeLink(link.id)}
										className="size-8"
									/>
								)}
							</div>
						) : link.state === "bad" ? (
							<div
								key={link.id}
								className="flex items-center gap-3 rounded-xl border border-line-2 p-2.5 text-[13px]"
							>
								<Icon name="warn" className="size-4" />
								<span className="grid min-w-0 flex-1">
									<b className="truncate">{link.url}</b>
									<span className="text-dim">{link.error}</span>
								</span>
								{!busy && (
									<IconButton
										icon="x"
										label="Remove link"
										onClick={() => importer.removeLink(link.id)}
										className="size-8"
									/>
								)}
							</div>
						) : (
							<AttachmentRow
								key={link.id}
								thumb={link.info?.thumbnail}
								length={link.info?.duration ? formatLength(link.info.duration) : ""}
								title={link.info?.title ?? link.url}
								sub={link.info?.uploader || "Video link"}
								disabled={busy}
								onRemove={() => importer.removeLink(link.id)}
							/>
						),
					)}
					{draft.files.map((file) => (
						<AttachmentRow
							key={file.id}
							title={file.name}
							sub={`${formatSize(file.size)} · uploaded file`}
							disabled={busy}
							onRemove={() =>
								void importer
									.removeFile(file.id)
									.catch((e) => toast(errorText(e), "error"))
							}
						/>
					))}
					{used > 0 && used < 5 && !busy && (
						<button
							type="button"
							onClick={handleUpload}
							className="flex h-10 items-center gap-2 rounded-xl border border-dashed border-line-2 px-3 text-[13px] text-dim hover:text-text"
						>
							<Icon name="plus" className="size-4" />
							Add another video
							<span className="ml-auto text-xs">{used} of 5</span>
						</button>
					)}
				</div>
			)}
			<div className="flex flex-wrap items-center gap-1 border-t border-line px-2.5 py-2 [&_[role=combobox]]:max-w-40 [&_[role=combobox]]:px-2">
				<button
					type="button"
					onClick={handleUpload}
					disabled={busy || draft.busy}
					title="Upload a video file"
					className="inline-flex h-9 items-center gap-2 rounded-full bg-muted px-3.5 text-[13px] font-medium hover:bg-strong disabled:opacity-45"
				>
					<Icon name="up" className="size-4" />
					Upload
				</button>
				{!creatorId && campaigns.length > 0 && (
					<Picker
						label="Campaign"
						value={campaign}
						onChange={setCampaign}
						items={[
							{
								value: "",
								label: "No campaign",
								leading: <Icon name="money" className="size-4 text-dim" />,
							},
							...campaigns.map((c) => ({
								value: c.key,
								label: c.name,
								leading: <Avatar name={c.name} className="size-5 text-[10px]" />,
							})),
						]}
					/>
				)}
				{!creatorId && (
					<Picker
						label="File under streamer"
						value={creator}
						onChange={setCreator}
						items={[
							{
								value: "",
								label: "No streamer",
								leading: <Icon name="user" className="size-4 text-dim" />,
							},
							...creators.map((c) => ({
								value: c.id,
								label: c.name,
								leading: <CreatorAvatar creator={c} className="size-5 text-[10px]" />,
							})),
						]}
					/>
				)}
				{!creatorId && templates.length > 0 && (
					<Picker
						label="Style"
						value={template}
						onChange={setTemplate}
						items={[
							{
								value: "",
								label: `Style ${defaultTemplate?.name ?? "default"}`,
								hint: inheritedTemplate ? "Streamer style" : "Your default style",
								leading: <StyleMini look={defaultTemplate?.look} />,
							},
							...templates.map((t) => ({
								value: t.id,
								label: t.name,
								leading: <StyleMini look={t.look} />,
							})),
						]}
					/>
				)}
				<span className="grow" />
				{!creatorId && (
					<button
						type="button"
						aria-expanded={optionsOpen}
						aria-label="Options"
						title="Options"
						onClick={() => setOptionsOpen((open) => !open)}
						className={cx(
							"grid size-9 place-items-center rounded-full text-dim hover:bg-muted hover:text-text",
							{ "bg-strong text-text": optionsOpen },
						)}
					>
						<Icon name="sliders" className="size-4" />
					</button>
				)}
				<Button type="submit" variant="primary" disabled={busy || draft.busy}>
					{busy ? (
						<>
							<Spinner className="border-ink/30 border-t-ink" />
							{draft.queued ? "Finding video" : "Starting"}
						</>
					) : (
						<>
							<Icon name="scissors" className="size-4" />
							Make clips{ready > 1 ? ` (${ready})` : ""}
						</>
					)}
				</Button>
			</div>
			{chosenTemplate?.hq && !creatorId && (
				<p className="flex items-center gap-2 border-t border-line px-4 py-2 text-xs text-dim">
					<Icon name="bolt" className="size-3.5" />
					This style zooms in, so its clips are fetched in high quality. They take a
					little longer.
				</p>
			)}
			{!creatorId && (
				<div
					inert={!optionsOpen}
					className={cx(
						"grid transition-[grid-template-rows] duration-300 ease-out",
						optionsOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
					)}
				>
					<div className="overflow-hidden">
						<OptionsPanel
							values={values}
							set={set}
							arabicReady={Boolean(data?.tools["speech-ar"])}
						/>
					</div>
				</div>
			)}
		</form>
	);
};
