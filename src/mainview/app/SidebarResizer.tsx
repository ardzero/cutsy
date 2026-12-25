import type { FocusEvent, KeyboardEvent, PointerEvent } from "react";
import { SIDEBAR_WIDTH } from "../../shared/model";
import { act, setShell, useShell, useSnapshot } from "../lib/store";

const clamp = (width: number) =>
	Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width)));

export const useSidebarWidth = () => {
	const saved = useSnapshot()?.settings.sidebarWidth;
	const { sidebarWidth } = useShell();
	return clamp(
		sidebarWidth ?? (typeof saved === "number" ? saved : SIDEBAR_WIDTH.default),
	);
};

const saveWidth = (width: number) => {
	setShell({ sidebarWidth: width });
	void act({ type: "saveSettings", settings: { sidebarWidth: width } });
};

/* The open sidebar's right edge: drag it, use the arrow keys, or double click to reset. */
export const SidebarResizer = ({ width }: { width: number }) => {
	const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) return;
		const handle = event.currentTarget;
		const sidebar = handle.parentElement!;
		const startX = event.clientX;
		let next = width;
		// Moves the sidebar directly, so the page doesn't re-render on every pixel.
		const handleMove = (move: globalThis.PointerEvent) => {
			next = clamp(width + move.clientX - startX);
			sidebar.style.setProperty("--sidebar-width", `${next}px`);
		};
		// Fires when the pointer is released and also when the drag is interrupted.
		const handleEnd = () => {
			handle.removeEventListener("pointermove", handleMove);
			delete sidebar.dataset.resizing;
			if (next !== width) saveWidth(next);
		};
		sidebar.dataset.resizing = "";
		handle.setPointerCapture(event.pointerId);
		handle.addEventListener("pointermove", handleMove);
		handle.addEventListener("lostpointercapture", handleEnd, { once: true });
	};
	const handleKeyDown = (event: KeyboardEvent) => {
		const next = {
			ArrowLeft: width - 10,
			ArrowRight: width + 10,
			Home: SIDEBAR_WIDTH.min,
			End: SIDEBAR_WIDTH.max,
		}[event.key];
		if (next === undefined) return;
		event.preventDefault();
		if (clamp(next) !== width) saveWidth(clamp(next));
	};
	/* The window hands focus to the handle on launch, and WebKit counts that as focus-visible.
	   Tabbing in ends with a keyup here, so the line shows only once a key reaches the handle. */
	const handleKeyUp = (event: KeyboardEvent<HTMLDivElement>) => {
		event.currentTarget.dataset.keyboard = "";
	};
	const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
		delete event.currentTarget.dataset.keyboard;
	};
	return (
		<div
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an hr can't hold the line shown on hover
			role="separator"
			aria-label="Resize sidebar"
			aria-orientation="vertical"
			aria-valuenow={width}
			aria-valuemin={SIDEBAR_WIDTH.min}
			aria-valuemax={SIDEBAR_WIDTH.max}
			// oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a separator that resizes takes focus
			tabIndex={0}
			onPointerDown={handlePointerDown}
			onDoubleClick={() => saveWidth(SIDEBAR_WIDTH.default)}
			onKeyDown={handleKeyDown}
			onKeyUp={handleKeyUp}
			onBlur={handleBlur}
			// Starts below the title row, so it never competes with dragging the window.
			className="group absolute top-9 -right-1 bottom-0 z-20 w-2.5 cursor-col-resize touch-none outline-none select-none in-data-collapsed:hidden"
		>
			<span className="absolute inset-y-2 left-1 w-0.5 rounded-full bg-fg opacity-0 transition-opacity group-hover:opacity-30 group-hover:delay-100 group-data-keyboard:opacity-80 in-data-resizing:opacity-60" />
		</div>
	);
};
