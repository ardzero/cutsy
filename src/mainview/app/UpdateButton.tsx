import { HoverCard, HoverCardContent, HoverCardTrigger } from "@ui-sdk/react/hover-card";
import { cn } from "cn";
import { WHATS_NEW_URL } from "../../shared/release";
import { api } from "../lib/api";
import { useLive } from "../lib/resource";
import { navigate } from "../lib/store";
import { Icon } from "../ui/kit";
import { timeAgo } from "./data";
import { popClass } from "./Notifications";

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
   Pressing it opens Settings › Updates; resting on it previews the release notes. */
export const UpdateButton = ({ className }: { className: string }) => {
	// "snapshot:" keys refresh when the background check writes a newer release.
	const state = useLive(
		"snapshot:update-state",
		async () => (await api.maintenance({ type: "updates", check: false })).state,
	).data;
	const version = state?.version && !state.switching ? state.version : "";
	const notes = useLive(version ? `release-notes:${version}` : null, () =>
		api.maintenance({ type: "releaseNotes", version }),
	).data;
	if (!version) return null;
	const handleClick = () => navigate({ view: "settings", tab: "updates" });
	const published = notes?.published ? Date.parse(notes.published) / 1000 : 0;
	return (
		<HoverCard>
			<HoverCardTrigger
				render={
					<button
						type="button"
						aria-label={`Update available, ${version}`}
						onClick={handleClick}
						className={cn(className, "text-rec opacity-100")}
					/>
				}
			>
				<Icon name="update" className="size-[19px]" />
			</HoverCardTrigger>
			<HoverCardContent
				side="top"
				align="center"
				sideOffset={8}
				className={cn(popClass, "grid w-[360px] gap-3 p-4")}
			>
				<div>
					<p className="text-sm font-semibold">Update ready to download</p>
					<p className="text-xs text-dim">
						{version}
						{published > 0 && ` · ${timeAgo(published)}`}
					</p>
				</div>
				{notes && notes.items.length > 0 && (
					<ul className="grid list-disc gap-1.5 pl-4 text-xs text-dim">
						{notes.items.map((item) => (
							<NoteItem key={item} text={item} />
						))}
					</ul>
				)}
				{notes && notes.more > 0 && (
					<p className="text-xs font-semibold">Plus {notes.more} more changes.</p>
				)}
				<a
					href={WHATS_NEW_URL}
					target="_blank"
					rel="noreferrer"
					className="inline-flex w-fit items-center gap-1 text-xs text-dim hover:text-text"
				>
					See what's new
					<Icon name="upright" className="size-3.5" />
				</a>
			</HoverCardContent>
		</HoverCard>
	);
};
