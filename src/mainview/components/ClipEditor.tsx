import { useCallback, useState } from "react";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Button, TextField, Textarea, formatDuration } from "./controls";
import { LookControls } from "./LookControls";
import { cleanLook } from "../../shared/templates";
import { api } from "../lib/api";
import type { Clip, Action } from "../../shared/model";
export const ClipEditor = ({
	clip,
	act,
	onClose,
}: {
	clip: Clip;
	act: (action: Action) => Promise<unknown>;
	onClose: () => void;
}) => {
	const [draft, setDraft] = useState(clip);
	const [url, setUrl] = useState("");
	const [source, setSource] = useState(false);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [saved, setSaved] = useState(JSON.stringify(clip));
	const dirty = JSON.stringify(draft) !== saved;
	const previewId = source ? clip.jobId : clip.id;
	const handlePreviewMount = useCallback(
		(node: HTMLVideoElement | null) => {
			if (!node) return;
			let active = true;
			void api
				.mediaUrl(previewId, source)
				.then((value) => {
					if (active) setUrl(value);
				})
				.catch((cause) => {
					if (active) setError(String(cause));
				});
			return () => {
				active = false;
			};
		},
		[previewId, clip.file, source],
	);
	const update = <K extends keyof Clip>(key: K, value: Clip[K]) =>
		setDraft((current) => ({ ...current, [key]: value }));
	const handleSave = async (render: boolean) => {
		setBusy(true);
		try {
			setError("");
			await act({
				type: "saveClip",
				id: clip.id,
				changes: {
					start: draft.start,
					end: draft.end,
					hook: draft.hook,
					title: draft.title,
					description: draft.description,
					hashtags: draft.hashtags,
					words: draft.words,
					style: draft.style,
				},
				render,
			});
			setSaved(JSON.stringify(draft));
		} catch (e) {
			setError(String(e));
		} finally {
			setBusy(false);
		}
	};
	return (
		<section className="min-w-0">
			<div className="mb-6 flex items-center justify-between gap-4">
				<Button
					disabled={busy}
					onClick={() => {
						if (dirty) {
							setError("Save your edits or discard them before closing.");
							return;
						}
						onClose();
					}}
				>
					← Back to library
				</Button>
				<span className="muted">
					{formatDuration(draft.end - draft.start)} · {clip.state}
				</span>
				<Button disabled={busy} className="primary" onClick={() => handleSave(true)}>
					{busy ? "Saving…" : "Save and render"}
				</Button>
			</div>
			<div className="grid gap-8 lg:grid-cols-[minmax(300px,1fr)_minmax(300px,0.9fr)]">
				<div className="flex flex-col items-center gap-5">
					<div className="grid h-[min(580px,66vh)] max-w-full aspect-[9/16] place-items-center overflow-hidden rounded-[14px] border border-white/15 bg-[#080808] shadow-xl">
						<video
							ref={handlePreviewMount}
							src={url || undefined}
							controls
							playsInline
							aria-label="Clip preview"
							className="h-full w-full object-contain"
						/>
					</div>
					<div className="button-row">
						<Button onClick={() => setSource(!source)}>
							{source ? "Preview rendered clip" : "Preview source video"}
						</Button>
						<Button
							onClick={() => act({ type: "exportClip", id: clip.id })}
							disabled={!clip.file}
						>
							Export clip
						</Button>
					</div>
					{clip.renderedRevision < clip.revision && (
						<p className="notice">
							Edits need a render before the exported video changes.
						</p>
					)}
					{clip.error && (
						<p role="alert" className="error-banner">
							{clip.error}
						</p>
					)}
				</div>
				<div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 [&_h2]:mb-6">
					<h2>Make it yours</h2>
					<div className="form-grid">
						<TextField
							label="Start in seconds"
							type="number"
							value={String(draft.start)}
							onChange={(v) => update("start", Number(v))}
						/>
						<TextField
							label="End in seconds"
							type="number"
							value={String(draft.end)}
							onChange={(v) => update("end", Number(v))}
						/>
					</div>
					<TextField
						label="Hook on video"
						value={draft.hook}
						onChange={(v) => update("hook", v)}
					/>
					<TextField
						label="Post title"
						value={draft.title}
						onChange={(v) => update("title", v)}
					/>
					<Field>
						<FieldLabel>Post description</FieldLabel>
						<Textarea
							value={draft.description}
							onValueChange={(v) => update("description", v)}
						/>
					</Field>
					<TextField
						label="Hashtags"
						value={draft.hashtags.join(" ")}
						onChange={(v) =>
							update(
								"hashtags",
								v
									.split(/\s+/)
									.filter(Boolean)
									.map((t) => t.replace(/^#/, "")),
							)
						}
					/>
					<LookControls
						look={draft.style.look || cleanLook({})}
						onChange={(look) => update("style", { ...draft.style, look })}
					/>
					<p role="status">
						{busy ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
					</p>
					<Button
						disabled={busy || !dirty}
						onClick={() => {
							setDraft(clip);
							setSaved(JSON.stringify(clip));
							setError("");
						}}
					>
						Discard changes
					</Button>
					<Button disabled title="Posting is deferred">
						Post now
					</Button>
					<Button disabled={busy} onClick={() => handleSave(false)}>
						Save edits without rendering
					</Button>
					{error && (
						<p role="alert" className="error-banner">
							{error}
						</p>
					)}
				</div>
			</div>
			<section className="mt-8 border-t border-[var(--border)] pt-6 [&>p]:mt-2.5 [&>p]:mb-5">
				<h2>Transcript and timing</h2>
				<p className="muted">
					Words keep their original source timestamps. Change the text to fix a caption.
				</p>
				<div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-4">
					{draft.words.map((word, index) => (
						<div
							key={index}
							className="space-y-2 rounded-lg border border-[var(--border)] p-3"
						>
							<TextField
								label={`Word ${index + 1}`}
								value={word.w}
								onChange={(value) =>
									update(
										"words",
										draft.words.map((item, i) =>
											i === index ? { ...item, w: value } : item,
										),
									)
								}
							/>
							{(["s", "e"] as const).map((key) => (
								<TextField
									key={key}
									label={key === "s" ? "Start (seconds)" : "End (seconds)"}
									type="number"
									value={String(word[key])}
									onChange={(value) =>
										update(
											"words",
											draft.words.map((item, i) =>
												i === index ? { ...item, [key]: Number(value) } : item,
											),
										)
									}
								/>
							))}
						</div>
					))}
				</div>
			</section>
		</section>
	);
};
