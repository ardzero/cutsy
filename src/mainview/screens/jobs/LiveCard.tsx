import { useState } from "react";
import { act, toast } from "../../lib/store";
import { ask } from "../../ui/dialog";
import { Button, Pill } from "../../ui/kit";
import { formatLength } from "../../app/format";
import { ClipTile } from "./ClipTile";
import type { Clip, Job } from "../../../shared/model";

type Verdict = {
	t?: number;
	at?: number;
	result?: string;
	reason?: string;
	score?: number;
};
type LiveState = {
	status?: string;
	note?: string;
	elapsed?: number;
	bufferSeconds?: number;
	chatOnline?: boolean;
	chatMessages?: number;
	verdicts?: Verdict[];
};

const Stat = ({ value, label }: { value: string | number; label: string }) => (
	<div className="grid gap-0.5 rounded-xl bg-muted px-4 py-3">
		<b className="text-lg font-semibold tabular-nums">{value}</b>
		<span className="text-xs text-dim">{label}</span>
	</div>
);

export const LiveCard = ({ job, clips }: { job: Job; clips: Clip[] }) => {
	const live = (job.checkpoint.live ?? {}) as LiveState;
	const [busy, setBusy] = useState(false);
	const verdicts = live.verdicts ?? [];
	const buffer = live.bufferSeconds ?? 0;
	const handleClip = async (seconds: number) => {
		setBusy(true);
		try {
			await act({ type: "clipLast", id: job.id, seconds });
			toast(`Clipping the last ${seconds} seconds`, "ok");
		} catch {
			/* reported by act */
		} finally {
			setBusy(false);
		}
	};
	const handleStop = async () => {
		if (
			!(await ask(
				"Stop recording?",
				"Clips already made stay. Cutsy stops watching this stream until you start it again.",
				"Stop",
				true,
			))
		)
			return;
		await act({ type: "stopLive", id: job.id }).catch(() => {});
	};
	const visible = clips.filter((clip) => clip.state !== "dropped").reverse();
	return (
		<section className="grid gap-5 rounded-2xl border border-line-2 bg-muted p-5">
			<div className="flex flex-wrap items-start gap-4">
				<div className="min-w-0 flex-1">
					<Pill tone="solid">
						<span className="size-1.5 animate-pulse-dot rounded-full bg-ink" />
						Live
					</Pill>
					<h3 className="mt-2 truncate text-base font-semibold">{job.title}</h3>
					<p className="text-xs text-dim">{live.note || job.stage}</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						variant="primary"
						icon="scissors"
						disabled={busy}
						onClick={() => void handleClip(30)}
					>
						Clip last 30s
					</Button>
					<Button disabled={busy} onClick={() => void handleClip(60)}>
						Last 60s
					</Button>
					<Button variant="danger" icon="stop" onClick={() => void handleStop()}>
						Stop
					</Button>
				</div>
			</div>
			<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
				<Stat value={formatLength(live.elapsed ?? 0)} label="Recorded" />
				<Stat
					value={
						buffer < 60 ? `${Math.round(buffer)} s` : `${Math.floor(buffer / 60)} min`
					}
					label="Kept in buffer"
				/>
				<Stat value={verdicts.length} label="AI checks" />
				<Stat value={visible.length} label="Clips so far" />
			</div>
			<div className="grid gap-3 sm:grid-cols-2">
				<div className="rounded-xl bg-muted p-4">
					<h4 className="mb-2 text-xs font-semibold text-dim">Latest AI decisions</h4>
					<div className="grid gap-1 text-[13px]">
						{verdicts.length ? (
							verdicts.slice(0, 4).map((verdict, index) => (
								<div key={index} className="truncate">
									{typeof verdict.t === "number" ? `${formatLength(verdict.t)} · ` : ""}
									<span className="text-dim">
										{verdict.result ?? verdict.reason ?? "Checked"}
									</span>
								</div>
							))
						) : (
							<div className="text-dim">First check soon</div>
						)}
					</div>
				</div>
				<div className="rounded-xl bg-muted p-4">
					<h4 className="mb-2 text-xs font-semibold text-dim">Chat</h4>
					<p className="text-[13px]">
						{live.chatOnline
							? `Reading chat · ${(live.chatMessages ?? 0).toLocaleString()} messages so far`
							: "Chat isn't connected for this stream. Clips are picked from what is said."}
					</p>
				</div>
			</div>
			{job.error && (
				<p role="alert" className="text-[13px] text-bad">
					{job.error}
				</p>
			)}
			{visible.length > 0 && (
				<div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-4">
					{visible.map((clip) => (
						<ClipTile key={clip.id} clip={clip} selected={false} />
					))}
				</div>
			)}
		</section>
	);
};
