import { cn } from "cn";
import { navigate, useRoute, useSnapshot, type Route } from "../lib/store";
import { Button, Icon, type IconName } from "../ui/kit";
import { Hint } from "./Hint";
import { useUsage } from "./data";

type Notice = {
	icon: IconName;
	title: string;
	text: string;
	action: string;
	to: Route;
	urgent?: boolean;
};

/* The most important thing stopping Cutsy from working, if any. */
const useNotice = (): Notice | undefined => {
	const data = useSnapshot();
	const { view } = useRoute();
	const usage = useUsage().data;
	if (!data) return;
	if (data.tools.ffmpeg === false)
		return {
			icon: "warn",
			title: "Video tools are missing",
			text: "Cutsy can't make clips until you repair them.",
			action: "Open Storage",
			to: { view: "settings", tab: "storage" },
			urgent: true,
		};
	if (data.storage.total > 0 && data.storage.free < 2e9 && view !== "settings")
		return {
			icon: "warn",
			title: "Your drive is almost full",
			text: "Cutsy can't take new videos. Free up space, or move its folder to a bigger drive.",
			action: "Open Storage",
			to: { view: "settings", tab: "storage" },
			urgent: true,
		};
	if (!usage || view === "ai") return;
	if (!usage.ready)
		return {
			icon: "bolt",
			title: "Add your AI key",
			text: "Cutsy can't make clips or record until you do.",
			action: "Add AI key",
			to: { view: "ai" },
		};
	if (usage.problem)
		return {
			icon: "warn",
			title: "The AI isn't answering",
			text: `${usage.problem} Cutsy can't pick clips until this is fixed.`,
			action: "Open AI",
			to: { view: "ai" },
		};
};

/* Sits above the buttons at the bottom of the sidebar. Collapsed, only its icon shows. */
export const SidebarNotice = () => {
	const notice = useNotice();
	if (!notice) return null;
	const handleOpen = () => navigate(notice.to);
	const tone = { "text-warn": notice.icon === "warn" };
	return (
		<div role={notice.urgent ? "alert" : "status"} className="animate-rise">
			<div className="mx-1.5 grid gap-2.5 border-b border-line pb-3 in-data-collapsed:hidden">
				<div className="grid gap-1">
					<b className={cn("flex items-center gap-1.5 text-xs font-semibold", tone)}>
						<Icon name={notice.icon} className="size-3.5 flex-none" />
						{notice.title}
					</b>
					<p className="line-clamp-4 text-xs text-dim" title={notice.text}>
						{notice.text}
					</p>
				</div>
				<Button size="sm" variant="primary" className="w-full" onClick={handleOpen}>
					{notice.action}
				</Button>
			</div>
			<Hint label={`${notice.title}. ${notice.action}`}>
				<button
					type="button"
					onClick={handleOpen}
					className={cn(
						"hidden size-9 place-items-center rounded-full bg-strong hover:bg-line-2 in-data-collapsed:grid",
						tone,
					)}
				>
					<Icon name={notice.icon} className="size-[18px]" />
				</button>
			</Hint>
		</div>
	);
};
