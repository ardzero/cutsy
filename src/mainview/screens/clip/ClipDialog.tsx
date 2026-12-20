import { useRef, useState, type ChangeEvent, type SyntheticEvent } from "react";
import type { TextChanges } from "../../../shared/jobs";
import type { Clip, Job } from "../../../shared/model";
import { useCreators } from "../../app/data";
import { formatLength, formatTrim } from "../../app/format";
import { StyleMini } from "../../app/StyleMini";
import { allTemplates, useTemplateCatalog } from "../../app/templates";
import { api } from "../../lib/api";
import { editingPaused, registerEditor } from "../../lib/editor-save";
import {
	act,
	errorText,
	openClip,
	refreshSnapshot,
	runSafe,
	toast,
	useOpenClip,
	useSnapshot,
} from "../../lib/store";
import { Modal, ask } from "../../ui/dialog";
import {
	Button,
	DisabledNote,
	FieldRow,
	Icon,
	IconButton,
	Spinner,
	TextArea,
	TextInput,
} from "../../ui/kit";
import { Picker } from "../../ui/Picker";
import { copyPostText, useClipUrl, useJobThumb } from "../jobs/ClipTile";

const SAVE_DELAY = 600;
const invalidWord = (w: Clip["words"][number]) =>
	!Number.isFinite(w.s) || !Number.isFinite(w.e) || w.s < 0 || w.e < w.s;
const tagsText = (tags: string[]) =>
	tags.map((t) => `#${t.replace(/^#+/, "")}`).join(" ");
const tagsList = (text: string) =>
	text
		.split(/\s+/)
		.map((t) => t.replace(/^#+/, ""))
		.filter(Boolean);

const SoundGlyph = ({ muted }: { muted: boolean }) => (
	<svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
		<path
			d="M4 9.5v5a1 1 0 0 0 1 1h3l4.4 3.6a.8.8 0 0 0 1.3-.6V5.5a.8.8 0 0 0-1.3-.6L8 8.5H5a1 1 0 0 0-1 1Z"
			fill="currentColor"
		/>
		<path
			d={
				muted ? "m17 9.5 5 5m0-5-5 5" : "M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"
			}
			stroke="currentColor"
			strokeWidth="1.8"
			fill="none"
			strokeLinecap="round"
		/>
	</svg>
);

const Player = ({ src, poster }: { src: string; poster?: string }) => {
	const videoRef = useRef<HTMLVideoElement>(null);
	const boxRef = useRef<HTMLDivElement>(null);
	const [paused, setPaused] = useState(true);
	const [muted, setMuted] = useState(false);
	const [time, setTime] = useState({ current: 0, duration: 0 });
	const handleToggle = () => {
		const v = videoRef.current;
		if (v) void (v.paused ? v.play().catch(() => {}) : v.pause());
	};
	const handleTime = (e: SyntheticEvent<HTMLVideoElement>) =>
		setTime({
			current: e.currentTarget.currentTime,
			duration: e.currentTarget.duration || 0,
		});
	const handleSeek = (e: ChangeEvent<HTMLInputElement>) => {
		const v = videoRef.current;
		if (v?.duration) v.currentTime = (Number(e.target.value) / 1000) * v.duration;
	};
	const handleMute = () => {
		if (videoRef.current) videoRef.current.muted = !videoRef.current.muted;
	};
	const handleFullscreen = () =>
		void (document.fullscreenElement
			? document.exitFullscreen()
			: boxRef.current?.requestFullscreen?.());
	const progress = time.duration ? Math.round((time.current / time.duration) * 1000) : 0;
	return (
		<div
			ref={boxRef}
			className="group/player relative size-full overflow-hidden bg-black"
		>
			{/* oxlint-disable-next-line jsx-a11y/media-has-caption -- clips render with burned-in captions */}
			<video
				ref={videoRef}
				src={src}
				poster={poster}
				autoPlay
				playsInline
				onClick={handleToggle}
				onPlay={() => setPaused(false)}
				onPause={() => setPaused(true)}
				onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
				onTimeUpdate={handleTime}
				onLoadedMetadata={handleTime}
				className="size-full object-contain"
			/>
			{paused && (
				<button
					type="button"
					aria-label="Play"
					onClick={handleToggle}
					className="absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-black shadow-xl"
				>
					<Icon name="play_f" className="size-6" />
				</button>
			)}
			<div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-linear-to-t from-black/75 to-transparent px-3 pt-8 pb-2.5 text-white">
				<button
					type="button"
					aria-label={paused ? "Play" : "Pause"}
					onClick={handleToggle}
					className="grid size-7 place-items-center rounded-md hover:bg-white/15"
				>
					<Icon name={paused ? "play_f" : "pause"} className="size-4" />
				</button>
				<input
					type="range"
					min={0}
					max={1000}
					step={1}
					value={progress}
					onChange={handleSeek}
					aria-label="Seek"
					style={{
						background: `linear-gradient(to right, white ${progress / 10}%, rgb(255 255 255 / 0.3) ${progress / 10}%)`,
					}}
					className="h-1 flex-1 cursor-pointer appearance-none rounded-full [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
				/>
				<span className="text-[11px] whitespace-nowrap tabular-nums">
					{formatLength(time.current)} / {formatLength(time.duration)}
				</span>
				<button
					type="button"
					aria-label={muted ? "Sound on" : "Sound off"}
					onClick={handleMute}
					className="grid size-7 place-items-center rounded-md hover:bg-white/15"
				>
					<SoundGlyph muted={muted} />
				</button>
				<button
					type="button"
					aria-label="Full screen"
					onClick={handleFullscreen}
					className="grid size-7 place-items-center rounded-md hover:bg-white/15"
				>
					<svg
						viewBox="0 0 24 24"
						className="size-4"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.9"
						strokeLinecap="round"
						aria-hidden="true"
					>
						<path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4" />
					</svg>
				</button>
			</div>
		</div>
	);
};

const Stage = ({ clip }: { clip: Clip }) => {
	const url = useClipUrl(clip);
	const thumb = useJobThumb(clip.jobId);
	if (clip.state === "failed")
		return (
			<div className="grid size-full place-items-center p-6 text-center text-sm text-white/80">
				{clip.error || "Could not make this clip."}
			</div>
		);
	if (clip.state !== "succeeded" || !clip.file)
		return (
			<div className="grid size-full place-items-center gap-3 text-sm text-white/80">
				<span className="flex items-center gap-2">
					<Spinner className="border-white/30 border-t-white" />
					{clip.state === "running" ? "Making this clip" : "Waiting its turn"}
				</span>
			</div>
		);
	return url ? (
		<Player key={`${clip.id}:${clip.renderedRevision}`} src={url} poster={thumb} />
	) : null;
};

const ClipPanel = ({ clip, job }: { clip: Clip; job: Job }) => {
	const creators = useCreators().data ?? [];
	const templates = allTemplates(useTemplateCatalog().data);
	const creator = creators.find((item) => item.id === job.options.creatorId);
	const done = clip.state === "succeeded" && Boolean(clip.file);
	const editable = done || clip.state === "failed";
	const [title, setTitle] = useState(clip.title);
	const [description, setDescription] = useState(clip.description);
	const [hashtags, setHashtags] = useState(tagsText(clip.hashtags));
	const [saved, setSaved] = useState("");
	const [writing, setWriting] = useState(false);
	const [draft, setDraft] = useState<NonNullable<Clip["draft"]>>(clip.draft ?? {});
	const [remaking, setRemaking] = useState(false);
	const [closing, setClosing] = useState(false);
	const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const pending = useRef<TextChanges>({});
	const saving = useRef(Promise.resolve());

	const template = draft.template ?? "";
	const corrections = draft.words;
	const hook = draft.hook ?? clip.hook;
	const start = draft.start ?? clip.start;
	const end = draft.end ?? clip.end;
	const words = corrections ?? clip.words;
	const currentStyle = templates.find(
		(t) => clip.style.look && JSON.stringify(t.look) === JSON.stringify(clip.style.look),
	);
	const invalidWords = words.some(invalidWord);
	const hasChanges = (v: NonNullable<Clip["draft"]>) =>
		Boolean(
			v.template ||
			v.words ||
			(v.hook ?? clip.hook) !== clip.hook ||
			(v.start ?? clip.start) !== clip.start ||
			(v.end ?? clip.end) !== clip.end,
		);
	const changedLook = hasChanges(draft);

	const flush = (patch: TextChanges = {}) => {
		clearTimeout(saveTimer.current);
		Object.assign(pending.current, patch);
		const save = saving.current.then(async () => {
			const changes = pending.current;
			if (!Object.keys(changes).length) return;
			pending.current = {};
			try {
				await api.jobs({ type: "text", id: clip.id, changes });
				if (!editingPaused()) await refreshSnapshot();
				setSaved("Saved");
				setTimeout(() => setSaved(""), 1500);
			} catch (error) {
				pending.current = { ...changes, ...pending.current };
				throw error;
			}
		});
		saving.current = save.catch(() => {});
		return save;
	};
	const queueSave = (patch: TextChanges) => {
		Object.assign(pending.current, patch);
		clearTimeout(saveTimer.current);
		saveTimer.current = setTimeout(
			() => void flush().catch((e) => toast(errorText(e), "error")),
			SAVE_DELAY,
		);
	};
	const handleDraft = (patch: NonNullable<Clip["draft"]>) => {
		if (editingPaused()) return;
		const next = { ...draft, ...patch };
		setDraft(next);
		if (!next.words?.some(invalidWord))
			queueSave({ draft: hasChanges(next) ? next : null });
	};
	const handleWord = (index: number, patch: Partial<Clip["words"][number]>) =>
		handleDraft({ words: words.map((w, i) => (i === index ? { ...w, ...patch } : w)) });
	const handleEditorRef = (node: HTMLDivElement | null) =>
		node
			? registerEditor(async () => {
					try {
						if (corrections && invalidWords)
							throw Error("Fix the word times or discard the changes before quitting.");
						await flush();
					} catch (e) {
						toast(errorText(e), "error");
						throw e;
					}
				})
			: undefined;
	const handleOpenChange = async (open: boolean) => {
		if (open || closing || editingPaused()) return;
		if (writing || remaking)
			return toast(
				writing
					? "Wait for the caption to finish writing."
					: "Wait for the remake to start.",
				"info",
			);
		const discardInvalid = invalidWords && corrections;
		if (
			discardInvalid &&
			!(await ask(
				"Discard invalid timing?",
				"Fix the word times to save this draft, or discard the unsaved edits.",
				"Discard",
				true,
			))
		)
			return;
		setClosing(true);
		try {
			await flush(discardInvalid ? { draft: null } : {});
			openClip(null);
		} catch (e) {
			toast(errorText(e), "error");
			setClosing(false);
		}
	};
	const handleWrite = async () => {
		setWriting(true);
		await runSafe(async () => {
			const spoken = await api.jobs({ type: "spoken", id: clip.id });
			const pick = await api.clipDescription({
				mode: "refresh",
				text: spoken.spoken || clip.description || clip.title,
				title: job.title,
				uploader: creator?.name ?? "",
				game: job.options.game,
			});
			if (editingPaused()) return;
			setTitle(pick.title);
			setDescription(pick.description);
			setHashtags(tagsText(pick.hashtags));
			await flush({
				title: pick.title,
				description: pick.description,
				hashtags: pick.hashtags,
			});
		});
		setWriting(false);
	};
	const handleRemake = async () => {
		setRemaking(true);
		await runSafe(
			async () => {
				await flush();
				await api.jobs({
					type: "render",
					id: clip.id,
					changes: {
						hook,
						start,
						end,
						...(template ? { templateId: template } : {}),
						...(corrections ? { words: corrections } : {}),
					},
				});
				await refreshSnapshot();
				setDraft({});
			},
			"Making the clip again. It updates here when it's ready.",
			"snapshot:",
		);
		setRemaking(false);
	};
	const handleDelete = async () => {
		const name = clip.title || clip.hook || "this clip";
		if (
			!(await ask("Delete this clip?", `"${name}" is removed for good.`, "Delete", true))
		)
			return;
		clearTimeout(saveTimer.current);
		await saving.current;
		openClip(null);
		await act({ type: "deleteClip", id: clip.id }).catch(() => {});
	};

	const duration = Number(job.checkpoint.duration);
	const earliest = clip.trimBounds?.start ?? 0;
	const latestEnd = Math.min(
		clip.trimBounds?.end ?? Infinity,
		Number.isFinite(duration) ? duration : clip.end,
	);
	const validTrim =
		end - start >= 3 && end - start <= 180 && start >= earliest && end <= latestEnd;
	const nudge = (v: number, d: number, min: number, max: number) =>
		Math.max(min, Math.min(max, Math.round((v + d) * 100) / 100));

	return (
		<Modal
			open
			onOpenChange={handleOpenChange}
			size="xl"
			title={clip.title || clip.hook || "Untitled clip"}
			description={[
				formatTrim(clip.end - clip.start),
				creator?.name,
				clip.score ? `Score ${clip.score}` : "",
			]
				.filter(Boolean)
				.join(", ")}
			className="h-[min(820px,calc(100vh-72px))]"
			flush
		>
			<div className="aspect-[9/16] h-full flex-none bg-black">
				<Stage clip={clip} />
			</div>
			<div className="flex min-w-[360px] flex-1 flex-col pt-4">
				<div
					ref={handleEditorRef}
					inert={closing || remaking || writing}
					className="flex min-h-0 flex-col"
				>
					<div className="grid flex-1 content-start gap-4 overflow-y-auto px-6 pb-5">
						<FieldRow
							label="Title"
							extra={
								<>
									<small className="text-faint" aria-live="polite">
										{saved}
									</small>
									<Button
										size="sm"
										variant="ghost"
										icon="bolt"
										disabled={writing}
										onClick={handleWrite}
										className="ml-auto"
									>
										{writing ? "Writing" : "Write again with AI"}
									</Button>
								</>
							}
						>
							<TextInput
								value={title}
								maxLength={100}
								onChange={(e) => {
									if (editingPaused()) return;
									setTitle(e.target.value);
									queueSave({ title: e.target.value });
								}}
								placeholder="What the post is called"
							/>
						</FieldRow>
						<FieldRow label="Caption">
							<TextArea
								value={description}
								rows={3}
								maxLength={2000}
								onChange={(e) => {
									if (editingPaused()) return;
									setDescription(e.target.value);
									queueSave({ description: e.target.value });
								}}
								placeholder="Write a caption"
							/>
						</FieldRow>
						<FieldRow label="Hashtags">
							<TextInput
								value={hashtags}
								onChange={(e) => {
									if (editingPaused()) return;
									setHashtags(e.target.value);
									queueSave({ hashtags: tagsList(e.target.value) });
								}}
								placeholder="#gaming #clips"
							/>
						</FieldRow>
						{editable && (
							<div className="grid gap-3 rounded-xl border border-line p-3">
								<div className="flex flex-wrap items-center gap-2">
									<span className="text-xs font-medium text-dim">Style</span>
									<Picker
										label="Style"
										value={template}
										onChange={(t) => handleDraft({ template: t })}
										className="border border-line"
										items={[
											{
												value: "",
												label: currentStyle?.name ?? "Current look",
												leading: <StyleMini look={clip.style.look} />,
											},
											...templates
												.filter((item) => item.id !== currentStyle?.id)
												.map((item) => ({
													value: item.id,
													label: item.name,
													leading: <StyleMini look={item.look} />,
												})),
										]}
									/>
								</div>
								<FieldRow label="Big text">
									<TextInput
										value={hook}
										maxLength={60}
										onChange={(e) => handleDraft({ hook: e.target.value })}
										placeholder="The text on top of the clip"
									/>
								</FieldRow>
								<div className="flex flex-wrap items-center gap-3 text-xs text-dim">
									<span className="font-medium">Trim</span>
									{(
										[
											["Start", start, "start", Math.max(earliest, end - 180), end - 3],
											["End", end, "end", start + 3, Math.min(latestEnd, start + 180)],
										] as const
									).map(([name, value, field, min, max]) => (
										<span key={name} className="flex items-center gap-1">
											<IconButton
												icon="minus"
												label={`${name} earlier`}
												className="size-7"
												disabled={value <= min || min > max}
												onClick={() =>
													handleDraft({ [field]: nudge(value, -0.5, min, max) })
												}
											/>
											<span className="min-w-14 text-center text-text tabular-nums">
												{formatTrim(value)}
											</span>
											<IconButton
												icon="plus"
												label={`${name} later`}
												className="size-7"
												disabled={value >= max || min > max}
												onClick={() =>
													handleDraft({ [field]: nudge(value, 0.5, min, max) })
												}
											/>
										</span>
									))}
									<span className="ml-auto tabular-nums">
										{formatTrim(end - start)} long
									</span>
								</div>
								{words.length > 0 && (
									<details>
										<summary className="cursor-pointer text-sm font-medium">
											Transcript and timing ({words.length})
										</summary>
										<p className="my-2 text-xs text-dim">
											Edit captions and source times in seconds. Make again applies your
											changes.
										</p>
										<div className="grid max-h-52 gap-1.5 overflow-auto p-1">
											<div className="grid grid-cols-[1fr_5rem_5rem] gap-2 text-xs text-dim">
												<span>Word</span>
												<span>Start</span>
												<span>End</span>
											</div>
											{words.map((word, index) => (
												<div
													key={index}
													className="grid grid-cols-[minmax(0,1fr)_5rem_5rem] gap-2"
												>
													<TextInput
														aria-label={`Word ${index + 1}`}
														maxLength={200}
														value={word.w}
														onChange={(e) => handleWord(index, { w: e.target.value })}
													/>
													{(["s", "e"] as const).map((f) => (
														<input
															key={f}
															type="number"
															min={0}
															step="0.01"
															aria-label={`${f === "s" ? "Start" : "End"} of word ${index + 1}`}
															className="min-w-0 rounded-lg border border-line bg-muted px-2 text-xs"
															value={Number.isFinite(word[f]) ? word[f] : ""}
															onChange={(e) =>
																handleWord(index, { [f]: e.currentTarget.valueAsNumber })
															}
														/>
													))}
												</div>
											))}
										</div>
									</details>
								)}
								{invalidWords && (
									<p className="text-xs text-bad">
										Each word needs a start time and an end at or after its start.
									</p>
								)}
								{!validTrim && (
									<p className="text-xs text-bad">
										Choose between 3 and 180 seconds within the available video.
									</p>
								)}
								{(changedLook || clip.state === "failed") && (
									<div className="flex items-center gap-2">
										{changedLook && (
											<Button
												size="sm"
												variant="ghost"
												onClick={() => {
													setDraft({});
													void runSafe(() => flush({ draft: null }));
												}}
											>
												Discard
											</Button>
										)}
										<Button
											size="sm"
											variant="primary"
											icon="scissors"
											disabled={remaking || invalidWords || !validTrim}
											onClick={handleRemake}
											className="ml-auto"
										>
											{changedLook ? "Make again" : "Try again"}
										</Button>
									</div>
								)}
							</div>
						)}
						<div className="h-px bg-line" />
						{done ? (
							<DisabledNote>
								Posting to YouTube, TikTok and Instagram isn't available in this version.
								Download the clip or copy its post text to post it yourself.
							</DisabledNote>
						) : (
							<p className="text-[13px] text-dim">
								{clip.state === "failed"
									? "This clip couldn't be made, so it can't be downloaded yet."
									: "It can be downloaded once it's made."}
							</p>
						)}
					</div>
					<footer className="flex items-center gap-2 border-t border-line px-6 py-3">
						{done && (
							<Button
								size="sm"
								variant="ghost"
								icon="down"
								onClick={() =>
									void act({ type: "exportClip", id: clip.id }).catch(() => {})
								}
							>
								Download
							</Button>
						)}
						<Button
							size="sm"
							variant="ghost"
							icon="copy"
							onClick={() =>
								void copyPostText({
									...clip,
									title,
									description,
									hashtags: tagsList(hashtags),
								})
							}
						>
							Copy post text
						</Button>
						<span className="grow" />
						<Button size="sm" variant="ghost" icon="trash" onClick={handleDelete}>
							Delete
						</Button>
					</footer>
				</div>
			</div>
		</Modal>
	);
};

export const ClipDialog = () => {
	const clipId = useOpenClip();
	const data = useSnapshot();
	const clip = clipId ? data?.clips.find((item) => item.id === clipId) : undefined;
	const job = clip ? data?.jobs.find((item) => item.id === clip.jobId) : undefined;
	return clip && job ? <ClipPanel key={clip.id} clip={clip} job={job} /> : null;
};
