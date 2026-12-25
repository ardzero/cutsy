import { useState } from "react";
import { act, toast, useSnapshot } from "../../lib/store";
import { cn } from "cn";
import { ask, askOptions } from "../../ui/dialog";
import { Button, Empty, Icon, IconButton, Pill } from "../../ui/kit";
import { jobCampaignKey, useCreators } from "../../app/data";
import { formatLength } from "../../app/format";
import { ClipTile, useJobThumb } from "./ClipTile";
import { LiveCard } from "./LiveCard";
import type { Clip, Job } from "../../../shared/model";

const isBusy = (job: Job) => job.state === "queued" || job.state === "running";
const isLive = (job: Job) => job.kind === "live" && isBusy(job);

type Selection = { jobs: Set<string>; clips: Set<string> };

const JobCard = ({
	job,
	clips,
	creatorName,
	selection,
	onToggleJob,
	onToggleClip,
}: {
	job: Job;
	clips: Clip[];
	creatorName: string;
	selection: Selection;
	onToggleJob: (checked: boolean) => void;
	onToggleClip: (id: string, checked: boolean) => void;
}) => {
	const thumb = useJobThumb(job.id);
	const busy = isBusy(job);
	const duration = Number(job.checkpoint.duration ?? 0);
	const visible = clips.filter((clip) => clip.state !== "dropped");
	const meta = [
		creatorName,
		duration ? `${formatLength(duration)} long` : "",
		visible.length ? `${visible.length} clip${visible.length === 1 ? "" : "s"}` : "",
		job.kind === "live" ? `recording, ${job.stage.toLowerCase()}` : "",
	]
		.filter(Boolean)
		.join(" · ");
	const noClips = job.state === "succeeded" && !visible.length && job.kind !== "live";
	const handleDelete = async () => {
		if (
			!(await ask(
				"Delete this video?",
				`"${job.title}" and its ${visible.length} clip${visible.length === 1 ? "" : "s"} are removed for good.`,
				"Delete",
				true,
			))
		)
			return;
		await act({ type: "deleteJob", id: job.id }).catch(() => {});
	};
	const runJob = (type: "cancelJob" | "retryJob") => () =>
		void act({ type, id: job.id }).catch(() => {});
	const handleDownloadAll = () => {
		const ids = visible.filter((clip) => clip.file).map((clip) => clip.id);
		if (ids.length) void act({ type: "exportClips", ids }).catch(() => {});
	};
	const handleClipAnyway = () =>
		void act({
			type: "importUrl",
			url: job.source,
			options: { ...job.options, force: true },
		})
			.then(() => toast("Looking again, closely", "ok"))
			.catch(() => {});
	return (
		<section className="grid gap-4 border-b border-line py-6 first:pt-2 last:border-b-0">
			<div className="flex items-start gap-4">
				<span className="relative grid h-[54px] w-24 flex-none place-items-center overflow-hidden rounded-xl bg-strong">
					{thumb ? (
						<img src={thumb} alt="" loading="lazy" className="size-full object-cover" />
					) : (
						<Icon
							name={job.kind === "url" ? "link" : "film"}
							className="size-5 text-dim"
						/>
					)}
					{duration > 0 && (
						<span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white">
							{formatLength(duration)}
						</span>
					)}
				</span>
				<div className="min-w-0 flex-1">
					<h3 className="truncate text-[15px] font-semibold" title={job.title}>
						{job.title}
					</h3>
					<p className="mt-0.5 truncate text-xs text-dim">{meta || job.stage}</p>
				</div>
				{!busy && (
					<div className="flex items-center gap-0.5">
						{visible.some((clip) => clip.file) && (
							<IconButton
								icon="down"
								label="Download all clips of this video"
								onClick={handleDownloadAll}
							/>
						)}
						<IconButton
							icon="trash"
							label="Delete this video and its clips"
							onClick={handleDelete}
						/>
						<label
							title="Select this video and its clips"
							className="grid size-9 place-items-center rounded-[10px] hover:bg-muted"
						>
							<input
								type="checkbox"
								aria-label="Select this video"
								checked={selection.jobs.has(job.id)}
								onChange={(event) => onToggleJob(event.target.checked)}
								className="size-4 accent-current"
							/>
						</label>
					</div>
				)}
			</div>
			{busy && (
				<div className="grid gap-2">
					<div
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- custom-styled animated progress bar
						role="progressbar"
						aria-label={`${job.title} progress`}
						aria-valuenow={Math.round(job.progress)}
						aria-valuemin={0}
						aria-valuemax={100}
						className="h-1.5 overflow-hidden rounded-full bg-strong"
					>
						<div
							className="h-full rounded-full bg-fg transition-[width] duration-700 ease-out"
							style={{ width: `${Math.max(2, Math.min(100, job.progress))}%` }}
						/>
					</div>
					<div className="flex items-center justify-between gap-3">
						<p className="text-xs text-dim">
							{job.stage} · {Math.floor(job.progress)}%
						</p>
						<Button size="sm" variant="ghost" icon="x" onClick={runJob("cancelJob")}>
							Cancel
						</Button>
					</div>
				</div>
			)}
			{noClips && (
				<div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-muted p-4">
					<span className="grid size-10 place-items-center rounded-full bg-strong">
						<Icon name="scissors" className="size-5" />
					</span>
					<div className="grid min-w-0 flex-1 gap-0.5">
						<b className="text-sm">No clip-worthy moments found</b>
						<span className="text-[13px] text-dim">
							{job.kind === "url"
								? "The AI didn't rate any moment highly enough. Press Clip anyway and it looks again, closely, and makes clips from the best moments there are."
								: "The AI didn't rate any moment highly enough. Add the video again with fewer, shorter clips to look closer."}
						</span>
					</div>
					{job.kind === "url" && (
						<Button variant="primary" icon="scissors" onClick={handleClipAnyway}>
							Clip anyway
						</Button>
					)}
				</div>
			)}
			{job.error && (
				<div
					role="alert"
					className="flex flex-wrap items-center gap-3 rounded-xl border border-line-2 px-4 py-3 text-[13px]"
				>
					<Icon name="warn" className="size-4" />
					<span className="min-w-0 flex-1">{job.error}</span>
					{["failed", "cancelled"].includes(job.state) && (
						<Button size="sm" onClick={runJob("retryJob")}>
							Try again
						</Button>
					)}
				</div>
			)}
			{job.state === "cancelled" && !job.error && (
				<div className="flex items-center gap-3 text-[13px] text-dim">
					<Pill>Cancelled</Pill>
					<Button size="sm" variant="ghost" onClick={runJob("retryJob")}>
						Start again
					</Button>
				</div>
			)}
			{visible.length > 0 && (
				<div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-4">
					{visible.map((clip) => (
						<ClipTile
							key={clip.id}
							clip={clip}
							selected={selection.clips.has(clip.id) || selection.jobs.has(job.id)}
							onSelect={(checked) => onToggleClip(clip.id, checked)}
						/>
					))}
				</div>
			)}
		</section>
	);
};

const SelectionBar = ({
	selection,
	clips,
	jobs,
	onClear,
	onAll,
}: {
	selection: Selection;
	clips: Clip[];
	jobs: Job[];
	onClear: () => void;
	onAll: () => void;
}) => {
	const count = selection.jobs.size + selection.clips.size;
	if (!count) return null;
	const covered = clips.filter(
		(clip) =>
			clip.file && (selection.clips.has(clip.id) || selection.jobs.has(clip.jobId)),
	);
	const handleDownload = () =>
		void act({ type: "exportClips", ids: covered.map((clip) => clip.id) }).catch(
			() => {},
		);
	const handleDelete = async () => {
		const answer = await askOptions({
			title: `Delete ${count} selected item${count === 1 ? "" : "s"}?`,
			text: "The selected videos, their clips and the selected clips are removed for good.",
			ok: "Delete",
			danger: true,
			mustType: count >= 10 ? "delete" : undefined,
		});
		if (!answer.ok) return;
		const results = await act({
			type: "batchDelete",
			jobIds: [...selection.jobs].filter((id) => jobs.some((job) => job.id === id)),
			clipIds: [...selection.clips].filter(
				(id) => !selection.jobs.has(clips.find((clip) => clip.id === id)?.jobId ?? ""),
			),
		}).catch(() => null);
		if (!Array.isArray(results)) return;
		const failures = results.flatMap((result: unknown) =>
			result &&
			typeof result === "object" &&
			"error" in result &&
			typeof result.error === "string"
				? [result.error]
				: [],
		);
		if (failures.length)
			toast("Could not delete " + failures.length + " items. " + failures[0], "error");
		onClear();
	};
	return (
		<div
			role="toolbar"
			aria-label="Selected items"
			className="sticky bottom-4 z-10 mx-auto mt-4 flex w-fit animate-rise flex-wrap items-center gap-2 rounded-2xl border border-line bg-panel px-4 py-2.5 shadow-2xl backdrop-blur-2xl"
		>
			<b className="mr-2 text-sm">{count} selected</b>
			<Button size="sm" onClick={onAll}>
				Select all
			</Button>
			<Button
				size="sm"
				variant="primary"
				icon="down"
				disabled={!covered.length}
				onClick={handleDownload}
			>
				Download
				{covered.length
					? ` ${covered.length} clip${covered.length === 1 ? "" : "s"}`
					: ""}
			</Button>
			<Button size="sm" variant="danger" icon="trash" onClick={handleDelete}>
				Delete
			</Button>
			<Button size="sm" variant="ghost" onClick={onClear}>
				Cancel
			</Button>
		</div>
	);
};

export const JobList = ({
	creatorId,
	campaignKey,
}: {
	creatorId?: string;
	campaignKey?: string;
}) => {
	const data = useSnapshot();
	const creators = useCreators().data ?? [];
	const [picked, setSelection] = useState<Selection>({
		jobs: new Set(),
		clips: new Set(),
	});
	if (!data) return null;
	const creatorNames = new Map(creators.map((c) => [c.id, c.name]));
	const clipsByJob = new Map<string, Clip[]>();
	for (const clip of data.clips) {
		const list = clipsByJob.get(clip.jobId);
		if (list) list.push(clip);
		else clipsByJob.set(clip.jobId, [clip]);
	}
	const all = data.jobs
		.filter(
			(job) =>
				job.kind !== "render" &&
				job.kind !== "cleanup" &&
				(!creatorId || job.options.creatorId === creatorId) &&
				(!campaignKey || jobCampaignKey(job) === campaignKey),
		)
		.sort((a, b) => b.createdAt - a.createdAt);
	const emptyText = campaignKey
		? {
				title: "No videos for this campaign yet",
				body: "Pick this campaign when you add a video or record a streamer, and its clips show up here.",
			}
		: creatorId
			? {
					title: "No clips for this streamer yet",
					body: "Start recording their stream, or paste a link to one of their videos above.",
				}
			: {
					title: "No videos yet",
					body: "Paste a link above and Cutsy finds the best moments and turns them into clips.",
				};
	const live = all.find(isLive);
	const jobs = all.filter((job) => job !== live);
	const visibleJobs = new Set(jobs.filter((job) => !isLive(job)).map((job) => job.id));
	const visibleClips = data.clips.filter(
		(clip) => visibleJobs.has(clip.jobId) && clip.state !== "dropped",
	);
	const selection: Selection = {
		jobs: new Set(
			jobs.filter((job) => !isBusy(job) && picked.jobs.has(job.id)).map((job) => job.id),
		),
		clips: new Set(
			visibleClips
				.filter((clip) => picked.clips.has(clip.id) && !picked.jobs.has(clip.jobId))
				.map((clip) => clip.id),
		),
	};
	const clipsOf = (jobId: string) => clipsByJob.get(jobId) ?? [];
	const handleToggle = (kind: keyof Selection, id: string, checked: boolean) =>
		setSelection((current) => {
			const next = new Set(current[kind]);
			if (checked) next.add(id);
			else next.delete(id);
			return { ...current, [kind]: next };
		});
	/* Unticking one clip of a selected video keeps its other clips selected. */
	const handleToggleClip = (jobId: string, id: string, checked: boolean) => {
		if (checked || !selection.jobs.has(jobId)) return handleToggle("clips", id, checked);
		const others = visibleClips.filter(
			(clip) =>
				clip.jobId === jobId &&
				clip.id !== id &&
				clip.state !== "queued" &&
				clip.state !== "running",
		);
		setSelection((current) => ({
			jobs: new Set([...current.jobs].filter((item) => item !== jobId)),
			clips: new Set([
				...[...current.clips].filter((item) => item !== id),
				...others.map((clip) => clip.id),
			]),
		}));
	};
	const handleClear = () => setSelection({ jobs: new Set(), clips: new Set() });
	const handleAll = () =>
		setSelection({
			jobs: new Set(jobs.filter((job) => !isBusy(job)).map((job) => job.id)),
			clips: new Set(),
		});
	return (
		<div>
			{live && <LiveCard job={live} clips={clipsOf(live.id)} />}
			{jobs.length ? (
				<div className={cn({ "mt-6": Boolean(live) })}>
					{jobs.map((job) =>
						isLive(job) ? (
							<div key={job.id} className="py-4">
								<LiveCard job={job} clips={clipsOf(job.id)} />
							</div>
						) : (
							<JobCard
								key={job.id}
								job={job}
								clips={clipsOf(job.id)}
								creatorName={
									creatorId ? "" : (creatorNames.get(job.options.creatorId ?? "") ?? "")
								}
								selection={selection}
								onToggleJob={(checked) => handleToggle("jobs", job.id, checked)}
								onToggleClip={(id, checked) => handleToggleClip(job.id, id, checked)}
							/>
						),
					)}
				</div>
			) : !live ? (
				<Empty icon="film" title={emptyText.title}>
					{emptyText.body}
				</Empty>
			) : null}
			<SelectionBar
				selection={selection}
				clips={visibleClips}
				jobs={jobs}
				onClear={handleClear}
				onAll={handleAll}
			/>
		</div>
	);
};
