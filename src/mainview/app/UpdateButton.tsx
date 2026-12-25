import { cn } from "cn";
import { useState } from "react";
import { WHATS_NEW_URL } from "../../shared/release";
import { version as installed } from "../../shared/version";
import { api } from "../lib/api";
import { invalidateResources, useLive } from "../lib/resource";
import { errorText, toast } from "../lib/store";
import { Modal } from "../ui/dialog";
import { Button, Icon } from "../ui/kit";
import { timeAgo } from "./data";
import { Hint } from "./Hint";

/* "**Title.** Detail" becomes a bold title and plain detail, as release notes write highlights. */
const NoteItem = ({ text }: { text: string }) => {
	const match = text.match(/^\*\*(.+?)\*\*\s*(.*)$/);
	if (!match) return <li>{text.replace(/\*\*/g, "")}</li>;
	return (
		<li>
			<b className="font-semibold text-text">{match[1]}</b> {match[2]}
		</li>
	);
};

/* Shows beside the bell only while a newer build is known, like T3 Code's update button.
   Pressing it opens a dialog with the release notes that installs the update. */
export const UpdateButton = ({ className }: { className: string }) => {
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	// "snapshot:" keys refresh when the background check writes a newer release.
	const state = useLive(
		"snapshot:update-state",
		async () => (await api.maintenance({ type: "updates", check: false })).state,
	).data;
	const version = state?.version && !state.switching ? state.version : "";
	const notes = useLive(version ? `release-notes:${version}` : null, () =>
		api.maintenance({ type: "releaseNotes", version }),
	).data;
	if (!version || !state) return null;
	const published = notes?.published ? Date.parse(notes.published) / 1000 : 0;
	const handleUpdate = async () => {
		setBusy(true);
		try {
			await api.maintenance({ type: "updateInstall" });
			setOpen(false);
			toast("Cutsy restarts once the update is installed.");
			invalidateResources("snapshot:update-state");
		} catch (error) {
			toast(errorText(error), "error");
		} finally {
			setBusy(false);
		}
	};
	return (
		<>
			<Hint label={`Update to ${version}`} side="top">
				<button
					type="button"
					onClick={() => setOpen(true)}
					className={cn(className, "text-rec opacity-100")}
				>
					<Icon name="update" className="size-6" />
				</button>
			</Hint>
			<Modal
				open={open}
				onOpenChange={setOpen}
				title="Update Cutsy?"
				size="sm"
				description={
					<>
						<span className="font-mono">{installed}</span> →{" "}
						<span className="font-mono text-text">{version}</span>
						{published > 0 && ` · ${timeAgo(published)}`}
					</>
				}
				footer={
					<>
						<Button variant="ghost" onClick={() => setOpen(false)}>
							Cancel
						</Button>
						<Button
							variant="primary"
							disabled={busy || !state.can}
							onClick={handleUpdate}
						>
							{busy ? "Updating…" : "Update"}
						</Button>
					</>
				}
			>
				<div className="grid gap-4 text-sm">
					{notes && notes.items.length > 0 && (
						<section className="grid gap-2">
							<p className="text-xs font-medium text-dim">What's new</p>
							<ul className="grid list-disc gap-1.5 pl-4 text-xs text-dim">
								{notes.items.map((item) => (
									<NoteItem key={item} text={item} />
								))}
							</ul>
							<a
								href={WHATS_NEW_URL}
								target="_blank"
								rel="noreferrer"
								className="inline-flex w-fit items-center gap-1 text-xs text-dim hover:text-text"
							>
								{notes.more > 0 ? `Plus ${notes.more} more changes` : "See what's new"}
								<Icon name="upright" className="size-3.5" />
							</a>
						</section>
					)}
					<p className="flex gap-2.5 rounded-xl bg-muted px-3 py-2.5 text-xs text-dim">
						<Icon
							name={state.can ? "refresh" : "warn"}
							className="mt-px size-4 flex-none"
						/>
						{state.can
							? "Cutsy restarts to finish. Your videos, clips and settings stay. If something is processing, the update waits until it is done."
							: state.why}
					</p>
				</div>
			</Modal>
		</>
	);
};
