import { useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { cx } from "../../lib/cx";
import { useLive, invalidateResources } from "../../lib/resource";
import { act, errorText, navigate, toast, useRoute } from "../../lib/store";
import { Button, Empty, Icon, IconButton, Skeleton, Spinner } from "../../ui/kit";
import { Modal, ask } from "../../ui/dialog";
import { allTemplates, useTemplateCatalog } from "../../app/templates";
import { useJobThumb } from "../jobs/ClipTile";
import { cleanLook, type Look, type TemplateRecord } from "../../../shared/templates";
import { StylePreview, reloadStyleSample } from "./StylePreview";
import { LookEditor, focusOf, type EditorTab } from "./LookEditor";

/* ---------- Unsaved changes, kept in this window for a week ---------- */

type Draft = { key: string; name: string; look: Look; tab: EditorTab; t: number };
const DRAFT_KEY = "cutsy:style-draft";
const readDraft = (key: string): Draft | null => {
	try {
		const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") as Draft | null;
		if (!draft || draft.key !== key || Date.now() - draft.t > 7 * 864e5) return null;
		return { ...draft, look: cleanLook(draft.look) };
	} catch {
		return null;
	}
};
const writeDraft = (draft: Draft | null) => {
	try {
		if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
		else localStorage.removeItem(DRAFT_KEY);
	} catch {
		/* Drafts are a convenience; editing works without them. */
	}
};

const refreshStyles = () => invalidateResources("snapshot:templates");
const run = async (action: Parameters<typeof act>[0], done?: string) => {
	try {
		await act(action);
		refreshStyles();
		if (done) toast(done, "ok");
		return true;
	} catch {
		return false;
	}
};

/* ---------- Preview video dialog ---------- */

type SampleVideo = {
	id: string;
	title: string;
	kind: string;
	streamer: string;
	picked: boolean;
	live: boolean;
};

const VideoRow = ({
	video,
	busy,
	disabled,
	onPick,
}: {
	video: SampleVideo;
	busy: boolean;
	disabled: boolean;
	onPick: () => void;
}) => {
	const thumb = useJobThumb(video.id);
	const meta = [
		video.streamer || (video.kind === "live" ? "Stream" : "Video"),
		video.kind === "live" && !video.live ? "Recorded" : "",
		video.picked ? "In use" : "",
	]
		.filter(Boolean)
		.join(" · ");
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onPick}
			className={cx(
				"flex w-full items-center gap-3 rounded-xl border border-line p-2 text-left hover:bg-muted disabled:opacity-60",
				{ "border-fg!": video.picked },
			)}
		>
			<span className="relative grid h-12 w-20 flex-none place-items-center overflow-hidden rounded-lg bg-strong">
				<Icon
					name={video.kind === "live" ? "radio" : "film"}
					className="size-4 text-dim"
				/>
				{thumb && (
					<img
						src={thumb}
						alt=""
						className="absolute inset-0 h-full w-full object-cover"
					/>
				)}
			</span>
			<span className="grid min-w-0 flex-1">
				<b className="truncate text-sm font-medium" title={video.title}>
					{video.title}
				</b>
				<small className="text-xs text-dim">{busy ? "Making the preview…" : meta}</small>
			</span>
			{busy ? (
				<Spinner className="size-4" />
			) : (
				video.picked && <Icon name="check" className="size-4" />
			)}
		</button>
	);
};

const PreviewVideoDialog = ({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) => {
	const videos = useLive(
		open ? "snapshot:style-videos" : null,
		async () => (await api.action({ type: "templateSampleVideos" })) as SampleVideo[],
	);
	const [busy, setBusy] = useState("");
	const handlePick = async (id: string) => {
		setBusy(id);
		try {
			await api.action({ type: "templateSamplePick", jobId: id });
			reloadStyleSample();
			invalidateResources("snapshot:style-videos");
			refreshStyles();
			toast("Styles now preview on that video.", "ok");
			onOpenChange(false);
		} catch (cause) {
			toast(errorText(cause), "error");
		} finally {
			setBusy("");
		}
	};
	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="Preview video"
			description="Its ten best-looking seconds play in every style."
		>
			{videos.error ? (
				<p className="text-sm text-dim">{videos.error}</p>
			) : !videos.data ? (
				<div className="grid gap-2">
					<Skeleton className="h-16" />
					<Skeleton className="h-16" />
				</div>
			) : videos.data.length ? (
				<div className="grid max-h-[50vh] gap-2 overflow-auto">
					{videos.data.map((video) => (
						<VideoRow
							key={video.id}
							video={video}
							busy={busy === video.id}
							disabled={Boolean(busy)}
							onPick={() => void handlePick(video.id)}
						/>
					))}
				</div>
			) : (
				<p className="rounded-xl border border-dashed border-line-2 p-5 text-center text-sm text-dim">
					Make clips from a video or a stream first. Its ten best-looking seconds play in
					every style.
				</p>
			)}
		</Modal>
	);
};

const PreviewVideoButton = ({ variant = "ghost" }: { variant?: "ghost" | "default" }) => {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button variant={variant} size="sm" icon="film" onClick={() => setOpen(true)}>
				Preview video
			</Button>
			{open && <PreviewVideoDialog open={open} onOpenChange={setOpen} />}
		</>
	);
};

/* ---------- The list ---------- */

const StyleCard = ({
	template,
	isDefault,
}: {
	template: TemplateRecord;
	isDefault: boolean;
}) => {
	const handleOpen = () =>
		navigate({
			view: "styles",
			id: template.builtin ? `copy-${template.id}` : template.id,
		});
	const handleDefault = () =>
		void run(
			{ type: "templateDefault", id: template.id },
			`${template.name} is now the default`,
		);
	const handleDelete = async () => {
		if (
			!(await ask(
				`Delete ${template.name}?`,
				"Videos and clips keep the look they were made with.",
				"Delete",
				true,
			))
		)
			return;
		await run({ type: "templateDelete", id: template.id });
	};
	return (
		<article className="grid min-w-0 content-start gap-2">
			<button
				type="button"
				onClick={handleOpen}
				aria-label={`${template.builtin ? "Copy and edit" : "Edit"} ${template.name}`}
				className={cx(
					"overflow-hidden rounded-xl border border-line transition-colors hover:border-line-2",
					{ "border-fg! ring-1 ring-fg": isDefault },
				)}
			>
				<StylePreview look={template.look} />
			</button>
			<div className="flex min-w-0 items-center justify-between gap-2">
				<b className="truncate text-sm font-semibold" title={template.name}>
					{template.name}
				</b>
				{isDefault && (
					<span className="inline-flex flex-none items-center gap-1 text-[11px] font-medium text-dim">
						<Icon name="check" className="size-3" />
						Default
					</span>
				)}
			</div>
			<div className="-mx-2 flex flex-wrap items-center gap-0.5">
				{template.builtin ? (
					<Button
						size="sm"
						variant="ghost"
						className="px-2"
						icon="copy"
						onClick={handleOpen}
					>
						Copy
					</Button>
				) : (
					<Button size="sm" variant="ghost" className="px-2" onClick={handleOpen}>
						Edit
					</Button>
				)}
				{!isDefault && (
					<Button size="sm" variant="ghost" className="px-2" onClick={handleDefault}>
						Make default
					</Button>
				)}
				{!template.builtin && (
					<>
						<IconButton
							icon="trash"
							label={`Delete ${template.name}`}
							className="size-8"
							onClick={() => void handleDelete()}
						/>
					</>
				)}
			</div>
		</article>
	);
};

const Grid = ({ title, children }: { title: string; children: ReactNode }) => (
	<section className="grid gap-3">
		<h2 className="text-[13px] font-semibold text-dim">{title}</h2>
		<div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-4 gap-y-6">
			{children}
		</div>
	</section>
);

const StyleList = () => {
	const catalog = useTemplateCatalog();
	if (catalog.error && !catalog.data)
		return (
			<Empty icon="sliders" title="Styles can't be loaded right now">
				{catalog.error}
			</Empty>
		);
	return (
		<div className="grid gap-6">
			<div className="flex items-center justify-end gap-2">
				<PreviewVideoButton />
				<Button
					size="sm"
					variant="primary"
					icon="plus"
					disabled={!catalog.data}
					onClick={() => navigate({ view: "styles", id: "new" })}
				>
					New style
				</Button>
			</div>
			{!catalog.data ? (
				<Grid title="Ready-made">
					{Array.from({ length: 6 }, (_, index) => (
						<Skeleton key={index} className="aspect-[9/16] rounded-xl" />
					))}
				</Grid>
			) : (
				<>
					{catalog.data.own.length > 0 && (
						<Grid title="Yours">
							{catalog.data.own.map((template) => (
								<StyleCard
									key={template.id}
									template={template}
									isDefault={template.id === catalog.data!.default}
								/>
							))}
						</Grid>
					)}
					<Grid title="Ready-made">
						{catalog.data.builtin.map((template) => (
							<StyleCard
								key={template.id}
								template={template}
								isDefault={template.id === catalog.data!.default}
							/>
						))}
					</Grid>
				</>
			)}
		</div>
	);
};

/* ---------- The editor ---------- */

type Start = { id: string | null; name: string; look: Look; dirty: boolean };

const startOf = (
	key: string,
	templates: TemplateRecord[],
	defaultId: string,
): Start | null => {
	if (key === "new") {
		const base = templates.find((template) => template.id === defaultId);
		return { id: null, name: "My style", look: cleanLook(base?.look ?? {}), dirty: true };
	}
	const copyOf = key.startsWith("copy-") ? key.slice(5) : "";
	const template = templates.find((item) => item.id === (copyOf || key));
	if (!template) return null;
	if (copyOf)
		return {
			id: null,
			name: `${template.name} copy`,
			look: structuredClone(template.look),
			dirty: true,
		};
	if (template.builtin) return null;
	return {
		id: template.id,
		name: template.name,
		look: structuredClone(template.look),
		dirty: false,
	};
};

const StyleEditor = ({ draftKey, start }: { draftKey: string; start: Start }) => {
	const [restored] = useState(() => readDraft(draftKey));
	const [name, setName] = useState(restored?.name ?? start.name);
	const [look, setLook] = useState(restored?.look ?? start.look);
	const [tab, setTab] = useState<EditorTab>(restored?.tab ?? "captions");
	const [dirty, setDirty] = useState(Boolean(restored) || start.dirty);
	const [saving, setSaving] = useState(false);
	const remember = (next: { name?: string; look?: Look; tab?: EditorTab }) =>
		writeDraft({
			key: draftKey,
			name: next.name ?? name,
			look: next.look ?? look,
			tab: next.tab ?? tab,
			t: Date.now(),
		});
	const handleLook = (next: Look) => {
		setLook(next);
		setDirty(true);
		remember({ look: next });
	};
	const handleName = (next: string) => {
		setName(next);
		setDirty(true);
		remember({ name: next });
	};
	const handleTab = (next: EditorTab) => {
		setTab(next);
		if (dirty) remember({ tab: next });
	};
	const handleBack = async () => {
		if (
			dirty &&
			!(await ask(
				"Leave without saving?",
				"Your changes to this style are lost.",
				"Leave",
				true,
			))
		)
			return;
		writeDraft(null);
		navigate({ view: "styles" });
	};
	const handleSave = async () => {
		if (!name.trim()) return toast("Give the style a name.", "error");
		setSaving(true);
		const saved = await run(
			start.id
				? { type: "templateEdit", id: start.id, name, look }
				: { type: "templateAdd", name, look, default: false },
			"Style saved",
		);
		setSaving(false);
		if (!saved) return;
		writeDraft(null);
		navigate({ view: "styles" });
	};
	return (
		<div className="grid gap-5">
			{restored && (
				<p className="rounded-xl border border-line bg-muted px-4 py-2.5 text-[13px]">
					Your unsaved changes are back.
				</p>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<Button size="sm" variant="ghost" onClick={() => void handleBack()}>
					<Icon name="caret" className="rotate-90" />
					Styles
				</Button>
				<input
					value={name}
					maxLength={40}
					onChange={(event) => handleName(event.target.value)}
					aria-label="Style name"
					placeholder="Style name"
					className="h-9 min-w-40 flex-1 rounded-[10px] border border-transparent bg-transparent px-2 text-[17px] font-semibold outline-none hover:border-line focus:border-line-2"
				/>
				<PreviewVideoButton variant="default" />
				<Button
					size="sm"
					variant="primary"
					icon="check"
					disabled={saving || !dirty}
					onClick={() => void handleSave()}
				>
					{saving ? "Saving…" : "Save changes"}
				</Button>
			</div>
			<div className="grid items-start gap-6 md:grid-cols-[minmax(220px,320px)_minmax(0,1fr)]">
				<div className="top-4 grid gap-2 md:sticky">
					<StylePreview
						look={look}
						onChange={handleLook}
						focus={focusOf(tab)}
						className="rounded-2xl shadow-2xl"
					/>
					<p className="text-center text-xs text-dim">
						Drag the captions or the heading to move them.
					</p>
				</div>
				<LookEditor tab={tab} onTab={handleTab} look={look} onChange={handleLook} />
			</div>
		</div>
	);
};

const EditorRoute = ({ draftKey }: { draftKey: string }) => {
	const catalog = useTemplateCatalog().data;
	if (!catalog) return <Skeleton className="h-[480px] rounded-2xl" />;
	const start = startOf(draftKey, allTemplates(catalog), catalog.default);
	if (!start)
		return (
			<Empty icon="sliders" title="That style isn't here any more">
				<Button onClick={() => navigate({ view: "styles" })}>All styles</Button>
			</Empty>
		);
	return <StyleEditor key={draftKey} draftKey={draftKey} start={start} />;
};

export const Styles = () => {
	const route = useRoute();
	return (
		<div className="mx-auto w-full max-w-[1180px] px-7 pt-5 pb-14">
			{route.id ? <EditorRoute draftKey={route.id} /> : <StyleList />}
		</div>
	);
};
