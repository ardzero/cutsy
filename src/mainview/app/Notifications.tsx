import { useState } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import { cn } from "cn";
import { api } from "../lib/api";
import { invalidateResources } from "../lib/resource";
import { navigate } from "../lib/store";
import { DuoIcon, Icon, Spinner, type IconName } from "../ui/kit";
import { Hint } from "./Hint";
import { timeAgo, useNotices } from "./data";

/* Shared look of the shell's popovers. */
export const popClass =
	"glass z-50 w-[320px] gap-0 overflow-visible rounded-2xl border border-line bg-transparent p-2 text-text shadow-2xl outline-none";

const NOTICE_ICON: Record<string, IconName> = {
	live: "radio",
	clips: "scissors",
	post: "warn",
	fail: "warn",
};

export const BellPopover = ({ className }: { className?: string }) => {
	const notices = useNotices();
	const [open, setOpen] = useState(false);
	const unread = notices.data?.unread ?? 0;
	const handleMarkRead = async () => {
		await api.maintenance({ type: "readNotices" });
		invalidateResources("snapshot:notices");
	};
	const handleOpenChange = (open: boolean) => {
		setOpen(open);
		if (open && unread) setTimeout(() => void handleMarkRead(), 1500);
	};
	const handleOpenNotice = (link: string) => {
		setOpen(false);
		const match = link.match(/creators\/([^/]+)/);
		if (match)
			navigate({ view: "creator", id: decodeURIComponent(match[1]!), tab: "clips" });
		else if (link.includes("videos") || link.includes("library"))
			navigate({ view: "library" });
	};
	return (
		<Popover open={open} onOpenChange={handleOpenChange}>
			<Hint label={unread ? `Notifications, ${unread} new` : "Notifications"} side="top">
				<PopoverTrigger data-tour="bell" className={className}>
					<DuoIcon name="bell" className="size-4" />
					{unread > 0 && (
						<span className="absolute top-0 right-0 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-fg px-0.5 text-[9px] font-bold text-ink">
							{unread > 9 ? "9+" : unread}
						</span>
					)}
				</PopoverTrigger>
			</Hint>
			<PopoverContent side="top" align="start" sideOffset={8} className={popClass}>
				<div className="flex items-center justify-between px-2 pt-1 pb-2">
					<PopoverTitle className="text-sm font-semibold">Notifications</PopoverTitle>
					{unread > 0 && (
						<button
							type="button"
							onClick={handleMarkRead}
							className="text-xs text-dim hover:text-text"
						>
							Mark all as read
						</button>
					)}
				</div>
				{notices.loading && !notices.data ? (
					<div className="grid place-items-center py-8">
						<Spinner />
					</div>
				) : notices.data?.items.length ? (
					<div className="grid max-h-[420px] gap-0.5 overflow-y-auto">
						{notices.data.items.map((notice) => (
							<button
								key={notice.id}
								type="button"
								onClick={() => handleOpenNotice(notice.link)}
								className={cn(
									"flex w-full gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-muted",
									{ "bg-muted": !notice.read },
								)}
							>
								<span className="grid size-8 flex-none place-items-center rounded-full bg-strong">
									<Icon name={NOTICE_ICON[notice.kind] ?? "bell"} className="size-4" />
								</span>
								<span className="grid min-w-0 gap-0.5">
									<b className="text-[13px] font-semibold">{notice.title}</b>
									{notice.body && <span className="text-xs text-dim">{notice.body}</span>}
									<small className="text-[11px] text-faint">{timeAgo(notice.t)}</small>
								</span>
							</button>
						))}
					</div>
				) : (
					<div className="grid justify-items-center gap-2 px-6 py-8 text-center text-[13px] text-dim">
						<Icon name="bell" className="size-6" />
						Nothing yet. Recordings and finished clips show up here.
					</div>
				)}
			</PopoverContent>
		</Popover>
	);
};
