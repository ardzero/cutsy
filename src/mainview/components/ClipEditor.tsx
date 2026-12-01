import { useCallback, useState } from "react";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Button, Choice, TextField, Textarea, formatDuration } from "./controls";
import { api } from "../lib/api";
import type { Clip, Action } from "../../shared/model";
export function ClipEditor({
	clip,
	act,
	onClose,
}: {
	clip: Clip;
	act: (action: Action) => Promise<unknown>;
	onClose: () => void;
}) {
	const [draft, setDraft] = useState(clip);
	const [url, setUrl] = useState("");
	const [source, setSource] = useState(false);
	const [error, setError] = useState("");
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
		} catch (e) {
			setError(String(e));
		}
	};
	return (
		<section className="min-w-0">
			<div className="mb-6 flex items-center justify-between gap-4">
				<Button onClick={onClose}>← Back to library</Button>
				<span className="muted">
					{formatDuration(draft.end - draft.start)} · {clip.state}
				</span>
				<Button className="primary" onClick={() => handleSave(true)}>
					Save and render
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
					<Choice
						label="Layout"
						value={draft.style.layout}
						onChange={(v) =>
							update("style", { ...draft.style, layout: v as Clip["style"]["layout"] })
						}
						items={[
							["blur", "Full frame · blurred fill"],
							["crop", "Fill the vertical frame"],
							["gameplay", "Gaming"],
							["facecam", "Facecam"],
							["podcast", "Podcast split screen"],
						]}
					/>
					<Choice
						label="Caption style"
						value={draft.style.preset}
						onChange={(v) =>
							update("style", { ...draft.style, preset: v as Clip["style"]["preset"] })
						}
						items={[
							["bounce", "Bounce"],
							["clean", "Clean"],
							["hype", "Hype"],
						]}
					/>
					<div className="form-grid">
						<TextField
							label="Caption size"
							type="number"
							value={String(draft.style.fontSize)}
							onChange={(v) => update("style", { ...draft.style, fontSize: Number(v) })}
						/>
						<TextField
							label="Caption height percent"
							type="number"
							value={String(draft.style.captionY)}
							onChange={(v) => update("style", { ...draft.style, captionY: Number(v) })}
						/>
					</div>
					<Button onClick={() => handleSave(false)}>Save edits without rendering</Button>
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
						<TextField
							key={`${index}-${word.s}`}
							label={`${formatDuration(word.s)} · word ${index + 1}`}
							value={word.w}
							onChange={(value) =>
								update(
									"words",
									draft.words.map((w, i) => (i === index ? { ...w, w: value } : w)),
								)
							}
						/>
					))}
				</div>
			</section>
		</section>
	);
}
