import { useState } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import type { Job } from "../../shared/model";
import { navigate, useSnapshot } from "../lib/store";
import { Hint } from "./Hint";
import { popClass } from "./Notifications";
import { plural } from "./data";

const isWorking = (job: Job) =>
	(job.state === "queued" || job.state === "running") &&
	job.kind !== "render" &&
	job.kind !== "cleanup";

/* What Cutsy is doing right now. Hidden while it's idle. */
export const Activity = () => {
	const [open, setOpen] = useState(false);
	const jobs = (useSnapshot()?.jobs ?? []).filter(isWorking);
	if (!jobs.length) return null;
	const recording = jobs.filter((job) => job.kind === "live").length;
	const making = jobs.length - recording;
	const label = [
		recording && `${recording} recording`,
		making && `${plural(making, "video")} in progress`,
	]
		.filter(Boolean)
		.join(", ");
	const handleOpenJob = (job: Job) => {
		setOpen(false);
		const { creatorId } = job.options;
		navigate(
			creatorId ? { view: "creator", id: creatorId, tab: "clips" } : { view: "library" },
		);
	};
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Hint label={label} side="top">
				<PopoverTrigger className="flex h-6 items-center gap-1.5 rounded-md bg-rec/15 px-2 text-xs font-medium text-rec hover:bg-rec/25">
					<span className="size-2 animate-pulse-dot rounded-full bg-rec" />
					{jobs.length}
				</PopoverTrigger>
			</Hint>
			<PopoverContent side="top" align="start" sideOffset={8} className={popClass}>
				<PopoverTitle className="px-2 pt-1 pb-2 text-sm font-semibold">
					Working on
				</PopoverTitle>
				<div className="grid max-h-[420px] gap-0.5 overflow-y-auto">
					{jobs.map((job) => (
						<button
							key={job.id}
							type="button"
							onClick={() => handleOpenJob(job)}
							className="grid gap-0.5 rounded-xl px-2 py-2 text-left outline-offset-[-2px] hover:bg-muted"
						>
							<span className="truncate text-[13px] font-medium">{job.title}</span>
							<span className="truncate text-xs text-dim">
								{job.kind === "live" ? "Recording" : job.stage}
							</span>
						</button>
					))}
				</div>
			</PopoverContent>
		</Popover>
	);
};
