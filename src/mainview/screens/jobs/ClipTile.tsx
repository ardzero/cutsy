import { api } from "../../lib/api";
import { useLive } from "../../lib/resource";
import { act, openClip, toast, useSnapshot } from "../../lib/store";
import { cn } from "cn";
import { ask } from "../../ui/dialog";
import { Icon, IconButton } from "../../ui/kit";
import { clipPostText, formatLength } from "../../app/format";
import type { Clip } from "../../../shared/model";

export const useClipUrl = (clip: Clip) =>
	useLive(clip.file ? `clip:${clip.id}:${clip.renderedRevision}` : null, () =>
		api.mediaUrl(clip.id),
	).data;

export const useJobThumb = (jobId: string) => {
	const job = useSnapshot()?.jobs.find((item) => item.id === jobId);
	const url = useLive(`thumb:${jobId}`, () => api.thumbnailUrl(jobId)).data;
	if (!url || job?.state === "queued") return;
	return (
		url +
		"&stage=" +
		encodeURIComponent(job?.state === "running" ? job.stage : (job?.state ?? "ready"))
	);
};

export const copyPostText = async (clip: Clip) => {
	try {
		await navigator.clipboard.writeText(clipPostText(clip));
		toast("Post text copied", "ok");
	} catch {
		toast("Couldn't copy the post text", "error");
	}
};

export const ClipTile = ({
	clip,
	selected,
	onSelect,
}: {
	clip: Clip;
	selected: boolean;
	onSelect?: (checked: boolean) => void;
}) => {
	const url = useClipUrl(clip);
	const thumb = useJobThumb(clip.jobId);
	const done = clip.state === "succeeded" && Boolean(clip.file);
	const busy = clip.state === "queued" || clip.state === "running";
	const failed = clip.state === "failed";
	const title = clip.title || clip.hook || "Untitled clip";
	const handleOpen = () => openClip(clip.id);
	const handleDelete = async () => {
		if (
			!(await ask("Delete this clip?", `"${title}" is removed for good.`, "Delete", true))
		)
			return;
		await act({ type: "deleteClip", id: clip.id }).catch(() => {});
	};
	const handleDownload = () =>
		void act({ type: "exportClip", id: clip.id }).catch(() => {});
	return (
		<article
			className={cn(
				"group/clip flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-muted transition-colors",
				{ "border-fg ring-1 ring-fg": selected },
			)}
		>
			<button
				type="button"
				onClick={handleOpen}
				aria-label={`Open clip: ${title}`}
				className="relative aspect-[9/16] w-full overflow-hidden bg-black text-left"
			>
				{done && url ? (
					<video
						src={url}
						poster={thumb}
						onLoadedMetadata={({ currentTarget }) => {
							currentTarget.currentTime = Math.min(1, currentTarget.duration / 2);
						}}
						preload="metadata"
						muted
						playsInline
						aria-hidden="true"
						className="size-full object-cover"
					/>
				) : thumb ? (
					<img
						src={thumb}
						alt=""
						className="size-full object-cover opacity-40 blur-[1px]"
					/>
				) : null}
				{!done && (
					<span className="absolute inset-0 grid place-items-center p-4 text-center text-xs font-medium text-white">
						{failed ? (
							"Could not make this clip. Open it to try again."
						) : (
							<span className="animate-shimmer">
								{clip.state === "running" ? "Making this clip" : "Waiting its turn"}
							</span>
						)}
					</span>
				)}
				{done && (
					<span className="absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition group-hover/clip:bg-black/25 group-hover/clip:opacity-100">
						<span className="grid size-12 place-items-center rounded-full bg-white/90 text-black">
							<Icon name="play" className="size-5" />
						</span>
					</span>
				)}
				<span
					title={clip.score ? "AI score" : "Made by hand"}
					className="absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur"
				>
					{clip.score ? `Score ${Math.round(clip.score)}` : "By hand"}
				</span>
				<span className="absolute top-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
					{formatLength(clip.end - clip.start)}
				</span>
			</button>
			<div className="flex flex-1 flex-col gap-2 p-3">
				<p className="line-clamp-2 text-[13px] leading-snug font-semibold" title={title}>
					{title}
				</p>
				<div className="@container -mx-1.5 mt-auto flex items-center gap-0.5">
					{!busy && onSelect && (
						<label
							title="Select this clip"
							className="grid size-7 flex-none place-items-center rounded-lg hover:bg-strong"
						>
							<input
								type="checkbox"
								aria-label="Select this clip"
								checked={selected}
								onChange={(event) => onSelect(event.target.checked)}
								className="size-4 accent-current"
							/>
						</label>
					)}
					{done && (
						<IconButton
							icon="down"
							label="Download"
							className="size-7"
							onClick={handleDownload}
						/>
					)}
					<IconButton
						icon="copy"
						label="Copy post text"
						className="size-7"
						onClick={() => void copyPostText(clip)}
					/>
					{!busy && (
						<IconButton
							icon="trash"
							label="Delete this clip"
							className="size-7"
							onClick={() => void handleDelete()}
						/>
					)}
					<span className="grow" />
					{done && (
						<button
							type="button"
							onClick={handleOpen}
							aria-label="Edit this clip"
							className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-fg px-2.5 text-[13px] font-medium text-ink hover:opacity-85"
						>
							<Icon name="scissors" className="size-3.5" />
							<span className="hidden @[15rem]:inline">Edit</span>
						</button>
					)}
				</div>
			</div>
		</article>
	);
};
