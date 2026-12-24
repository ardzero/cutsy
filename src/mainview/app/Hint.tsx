import type { ReactElement } from "react";
import {
	Tooltip,
	TooltipContent,
	TooltipShortcut,
	TooltipTrigger,
} from "@ui-sdk/react/tooltip";
import { shortcutOf } from "./CommandPalette";
import { useCollapsed } from "./Sidebar";

/* Names the button inside it on hover, with the keys that do the same thing if `command` has any.
   It is the button's accessible name too, so the button needs no aria-label or title. */
export const Hint = ({
	label,
	command,
	side = "right",
	children,
}: {
	label: string;
	command?: string;
	/* Beside the open sidebar's buttons. Collapsed, they stack, so it always goes right. */
	side?: "right" | "top" | "bottom";
	children: ReactElement;
}) => {
	const collapsed = useCollapsed();
	return (
		<Tooltip type="label" shortcut={command && shortcutOf(command)}>
			<TooltipTrigger render={children} />
			{/* No display class here: it would keep a closed hint on screen. */}
			<TooltipContent
				side={collapsed ? "right" : side}
				sideOffset={8}
				className="glass z-50 overflow-visible rounded-lg border border-line bg-transparent px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-text shadow-lg"
			>
				{label}
				{command && <TooltipShortcut className="ml-2 text-faint" />}
			</TooltipContent>
		</Tooltip>
	);
};
