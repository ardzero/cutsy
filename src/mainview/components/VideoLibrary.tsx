import { useState } from "react";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Dialog, DialogBackdrop, DialogClose } from "@ui-sdk/react/dialog";
import { Progress, ProgressTrack, ProgressIndicator } from "@ui-sdk/react/progress";
import { Button, formatDuration } from "./controls";
import { ClipCard, Thumbnail } from "./ClipCard";
import { DialogFrame } from "./DialogFrame";
import { LibraryIcon } from "./LibraryIcon";
import type { Action, Snapshot } from "../../shared/model";

export function VideoLibrary({
	data,
	act,
	onOpen,
}: {
	data: Snapshot;
	act: (action: Action) => Promise<unknown>;
	onOpen: (id: string) => void;
}) {
	const [selected, setSelected] = useState<string[]>([]);
	const [deleting, setDeleting] = useState<{
		type: "deleteJob" | "deleteClip";
		id: string;
	} | null>(null);
	const [error, setError] = useState("");
	const jobs = data.jobs.filter((job) => job.kind !== "render");
	function toggle(ids: string[], checked: boolean) {
		setSelected((current) =>
			checked
				? [...new Set([...current, ...ids])]
				: current.filter((id) => !ids.includes(id)),
		);
	}
	async function download(ids: string[]) {
		setError("");
		try {
			for (const id of ids) await act({ type: "exportClip", id });
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	}
	async function remove() {
		if (!deleting) return;
		try {
			await act(deleting);
			setDeleting(null);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	}
	return (
		<>
			{error && (
				<p className="err" role="alert">
					{error}
				</p>
			)}
			{!jobs.length && (
				<div className="empty">
					<LibraryIcon name="film" />
					<b>No videos yet</b>
					<p>Paste a link or upload a video above to make your first clips.</p>
				</div>
			)}
			{jobs.map((job) => {
				const clips = data.clips.filter((clip) => clip.jobId === job.id);
				const ids = clips.map((clip) => clip.id);
				const busy = ["queued", "running"].includes(job.state);
				const duration = Number(job.checkpoint.duration ?? 0);
				return (
					<section className="job" key={job.id}>
						<div className="job-head">
							<div className="jt">
								<div className="jthumb">
									<Thumbnail jobId={job.id} />
									{duration > 0 && <span className="du">{formatDuration(duration)}</span>}
								</div>
								<div>
									<h3>{job.title}</h3>
									<p className="sub">
										{duration > 0 ? `${formatDuration(duration)} long · ` : ""}
										{clips.length} {clips.length === 1 ? "clip" : "clips"}
									</p>
								</div>
							</div>
							{!busy && (
								<div className="row">
									<Button
										className="btn sm icon ghost"
										aria-label="Download all clips of this video"
										disabled={!clips.some((clip) => clip.file)}
										onClick={() =>
											void download(
												clips.filter((clip) => clip.file).map((clip) => clip.id),
											)
										}
									>
										<LibraryIcon name="down" />
									</Button>
									<Button
										className="btn sm icon ghost"
										aria-label="Delete this video and its clips"
										onClick={() => setDeleting({ type: "deleteJob", id: job.id })}
									>
										<LibraryIcon name="trash" />
									</Button>
									<Checkbox
										aria-label="Select this video"
										checked={ids.length > 0 && ids.every((id) => selected.includes(id))}
										onCheckedChange={(checked) => toggle(ids, checked === true)}
									>
										<CheckboxIndicator>
											<LibraryIcon name="check" />
										</CheckboxIndicator>
									</Checkbox>
								</div>
							)}
						</div>
						{busy && (
							<div className="busyrow">
								<Progress value={job.progress} aria-label={`Progress for ${job.title}`}>
									<ProgressTrack>
										<ProgressIndicator />
									</ProgressTrack>
								</Progress>
								<p className="sub">
									{job.stage} · {Math.floor(job.progress)}%
								</p>
								<Button
									className="btn sm ghost"
									onClick={() => void act({ type: "cancelJob", id: job.id })}
								>
									Cancel
								</Button>
							</div>
						)}
						{(job.error || job.state === "cancelled") && (
							<div className="err">
								{job.error ?? job.stage}
								<Button
									className="btn sm"
									disabled={job.stage === "Stopping"}
									onClick={() => void act({ type: "retryJob", id: job.id })}
								>
									Retry
								</Button>
							</div>
						)}
						<div className="grid">
							{clips.map((clip) => (
								<ClipCard
									key={clip.id}
									clip={clip}
									onOpen={() => onOpen(clip.id)}
									selected={selected.includes(clip.id)}
									onSelect={(checked) => toggle([clip.id], checked)}
									onDelete={() => setDeleting({ type: "deleteClip", id: clip.id })}
								/>
							))}
						</div>
					</section>
				);
			})}
			{selected.length > 0 && (
				<div className="selection-bar">
					<b>{selected.length} selected</b>
					<Button className="btn" onClick={() => void download(selected)}>
						Download
					</Button>
					<Button className="btn" onClick={() => setSelected([])}>
						Clear selection
					</Button>
				</div>
			)}
			<Dialog
				open={Boolean(deleting)}
				onOpenChange={(open) => {
					if (!open) setDeleting(null);
				}}
			>
				<DialogBackdrop className="dialog-backdrop" />
				<DialogFrame
					title={
						deleting?.type === "deleteJob"
							? "Delete this video and its clips?"
							: "Delete this clip?"
					}
					description="This removes it from your library. Queued and posted history must be kept."
					footer={
						<>
							<DialogClose className="btn">Cancel</DialogClose>
							<Button className="btn danger" onClick={() => void remove()}>
								Delete
							</Button>
						</>
					}
				>
					{null}
				</DialogFrame>
			</Dialog>
		</>
	);
}
