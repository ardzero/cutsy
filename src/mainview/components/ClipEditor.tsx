import { useEffect, useState } from "react";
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
	useEffect(() => {
		setDraft(clip);
	}, [clip.id]);
	useEffect(() => {
		void api
			.mediaUrl(source ? clip.jobId : clip.id, source)
			.then(setUrl)
			.catch((e) => setError(String(e)));
	}, [clip.id, clip.file, source]);
	const update = <K extends keyof Clip>(key: K, value: Clip[K]) =>
		setDraft((current) => ({ ...current, [key]: value }));
	async function save(render: boolean) {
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
	}
	return (
		<section className="editor">
			<div className="editor-top">
				<Button onClick={onClose}>← Back to library</Button>
				<span className="muted">
					{formatDuration(draft.end - draft.start)} · {clip.state}
				</span>
				<Button className="primary" onClick={() => save(true)}>
					Save and render
				</Button>
			</div>
			<div className="editor-grid">
				<div className="video-stage">
					<div className="video-frame">
						{url ? (
							<video key={url} src={url} controls playsInline aria-label="Clip preview" />
						) : (
							<p>Loading preview…</p>
						)}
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
				<div className="editor-controls">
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
					<Button onClick={() => save(false)}>Save edits without rendering</Button>
					{error && (
						<p role="alert" className="error-banner">
							{error}
						</p>
					)}
				</div>
			</div>
			<section className="caption-editor">
				<h2>Transcript and timing</h2>
				<p className="muted">
					Words keep their original source timestamps. Change the text to fix a caption.
				</p>
				<div className="word-grid">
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
