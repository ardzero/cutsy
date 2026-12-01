import { useCallback, useState } from "react";
import { Dialog, DialogBackdrop } from "@ui-sdk/react/dialog";
import { DialogFrame } from "./DialogFrame";
import { Button, TextField } from "./controls";
import { api } from "../lib/api";
import { LookControls } from "./LookControls";
import { StylePreview } from "./StylePreview";
import {
	cleanLook,
	type TemplateCatalog,
	type TemplateRecord,
} from "../../shared/templates";
import type { Action, Entity } from "../../shared/model";

type Draft = { id?: string; name: string; look: TemplateRecord["look"] };
export const Styles = ({
	act,
}: {
	templates: Entity[];
	act: (action: Action) => Promise<unknown>;
}) => {
	const [catalog, setCatalog] = useState<TemplateCatalog | null>(null);
	const [draft, updateDraft] = useState<Draft | null>(() => {
		try {
			const saved = JSON.parse(localStorage.getItem("cutsy:style-draft") || "null");
			if (saved && Date.now() - saved.t < 7 * 864e5)
				return { ...saved.draft, look: cleanLook(saved.draft.look) };
		} catch {}
		return null;
	});
	const setDraft = (next: Draft | null) => {
		updateDraft(next);
		try {
			if (next)
				localStorage.setItem(
					"cutsy:style-draft",
					JSON.stringify({ draft: next, t: Date.now() }),
				);
			else localStorage.removeItem("cutsy:style-draft");
		} catch {}
	};
	const [confirmation, setConfirmation] = useState<{
		title: string;
		description: string;
		accept: () => void;
	} | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [videos, setVideos] = useState<
		{ id: string; title: string; picked: boolean }[] | null
	>(null);
	const handleLoad = useCallback((node: HTMLElement | null) => {
		if (!node) return;
		let alive = true;
		void api
			.templateCatalog()
			.then((value) => {
				if (alive) setCatalog(value);
			})
			.catch((cause) => {
				if (alive) setError(String(cause));
			});
		return () => {
			alive = false;
		};
	}, []);
	const handleAction = async (action: Action) => {
		setBusy(true);
		setError("");
		try {
			await act(action);
			setCatalog(await api.templateCatalog());
			return true;
		} catch (cause) {
			setError(String(cause));
			return false;
		} finally {
			setBusy(false);
		}
	};
	const handleOpen = (template?: TemplateRecord) => {
		setDraft({
			id: template?.builtin ? undefined : template?.id,
			name: template ? `${template.name}${template.builtin ? " copy" : ""}` : "My style",
			look: structuredClone(
				template?.look ||
					[...(catalog?.own || []), ...(catalog?.builtin || [])].find(
						(t) => t.id === catalog?.default,
					)?.look ||
					cleanLook({}),
			),
		});
	};
	const handleVideos = async () => {
		setBusy(true);
		setError("");
		try {
			setVideos((await api.action({ type: "templateSampleVideos" })) as typeof videos);
		} catch (cause) {
			setError(String(cause));
		} finally {
			setBusy(false);
		}
	};
	const handleSave = async () => {
		if (!draft) return;
		if (!draft.name.trim()) {
			setError("Enter a style name");
			return;
		}
		if (
			await handleAction(
				draft.id
					? { type: "templateEdit", id: draft.id, name: draft.name, look: draft.look }
					: { type: "templateAdd", name: draft.name, look: draft.look, default: false },
			)
		)
			setDraft(null);
	};
	const renderCard = (template: TemplateRecord) => (
		<article key={template.id} className="flex min-w-0 flex-col gap-2">
			<button
				type="button"
				aria-label={`${template.builtin ? "Copy and edit" : "Edit"} ${template.name}`}
				onClick={() => handleOpen(template)}
				className="overflow-hidden rounded-xl border border-[var(--border)] p-0 hover:border-[var(--fg)]"
			>
				<StylePreview look={template.look} />
			</button>
			<div className="flex justify-between gap-2">
				<b className="truncate">{template.name}</b>
				{catalog?.default === template.id && <span>Default</span>}
			</div>
			<div className="flex flex-wrap gap-2">
				<Button className="btn sm" disabled={busy} onClick={() => handleOpen(template)}>
					{template.builtin ? "Copy" : "Edit"}
				</Button>
				{catalog?.default !== template.id && (
					<Button
						className="btn sm"
						disabled={busy}
						onClick={() =>
							void handleAction({ type: "templateDefault", id: template.id })
						}
					>
						Make default
					</Button>
				)}
				{!template.builtin && (
					<>
						<Button
							className="btn sm"
							disabled={busy}
							onClick={() =>
								void handleAction({ type: "templateDuplicate", id: template.id })
							}
						>
							Duplicate
						</Button>
						<Button
							className="btn sm"
							disabled={busy}
							onClick={() =>
								setConfirmation({
									title: `Delete ${template.name}?`,
									description: "Videos and clips keep the look they were made with.",
									accept: () => {
										void handleAction({ type: "templateDelete", id: template.id });
									},
								})
							}
						>
							Delete
						</Button>
					</>
				)}
			</div>
		</article>
	);
	return (
		<section ref={handleLoad} aria-label="Styles" className="space-y-5">
			<Dialog
				open={!!confirmation}
				onOpenChange={(open) => {
					if (!open) setConfirmation(null);
				}}
			>
				<DialogBackdrop className="dialog-backdrop" />
				{confirmation && (
					<DialogFrame
						children={null}
						title={confirmation.title}
						description={confirmation.description}
						footer={
							<>
								<Button className="btn" onClick={() => setConfirmation(null)}>
									Cancel
								</Button>
								<Button
									className="btn primary"
									onClick={() => {
										confirmation.accept();
										setConfirmation(null);
									}}
								>
									Confirm
								</Button>
							</>
						}
					/>
				)}
			</Dialog>
			{error && <p role="alert">{error}</p>}
			<div className="flex flex-wrap items-center justify-end gap-3">
				{draft && (
					<>
						<Button
							className="btn"
							disabled={busy}
							onClick={() =>
								setConfirmation({
									title: "Leave without saving?",
									description: "Your changes to this style are lost.",
									accept: () => setDraft(null),
								})
							}
						>
							Styles
						</Button>
						<div className="min-w-40 flex-1">
							<TextField
								label="Style name"
								value={draft.name}
								onChange={(name) => setDraft({ ...draft, name })}
							/>
						</div>
					</>
				)}
				<Button className="btn" disabled={busy} onClick={() => void handleVideos()}>
					Preview video
				</Button>
				<Button
					className="btn primary"
					disabled={busy || !catalog}
					onClick={() => (draft ? void handleSave() : handleOpen())}
				>
					{busy ? "Working…" : draft ? "Save changes" : "New style"}
				</Button>
			</div>
			{videos && (
				<section className="space-y-3 rounded-xl border border-[var(--border)] p-4">
					<div className="flex justify-between">
						<h2>Preview video</h2>
						<Button className="btn" onClick={() => setVideos(null)}>
							Close
						</Button>
					</div>
					{!videos.length && (
						<p>
							Make clips from a video or a stream first. Its ten best-looking seconds play
							in every style.
						</p>
					)}
					{videos.map((video) => (
						<Button
							className="btn mr-3"
							key={video.id}
							disabled={busy}
							onClick={async () => {
								if (await handleAction({ type: "templateSamplePick", jobId: video.id }))
									setVideos(null);
							}}
						>
							{video.title}
							{video.picked ? " · In use" : ""}
						</Button>
					))}
				</section>
			)}
			{!catalog && !error && <p role="status">Loading styles…</p>}
			{draft ? (
				<div className="grid items-start gap-8 md:grid-cols-[minmax(180px,300px)_minmax(300px,1fr)]">
					<div className="sticky top-4 overflow-hidden rounded-xl">
						<StylePreview
							look={draft.look}
							onChange={(look) => setDraft({ ...draft, look })}
						/>
						<p className="pt-3 text-sm text-[var(--dim)]">
							Drag the captions or the heading to move them.
						</p>
					</div>
					<LookControls
						look={draft.look}
						onChange={(look) => setDraft({ ...draft, look })}
					/>
				</div>
			) : (
				catalog && (
					<>
						{catalog.own.length > 0 && (
							<>
								<h2>Yours</h2>
								<div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3.5">
									{catalog.own.map(renderCard)}
								</div>
							</>
						)}
						<h2>Ready-made</h2>
						<div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3.5">
							{catalog.builtin.map(renderCard)}
						</div>
					</>
				)
			)}
		</section>
	);
};
