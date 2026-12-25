import { useState } from "react";
import { cn } from "cn";
import { api } from "../lib/api";

const CONTROLS = [
	["minimize", "Minimize", "M2 6h8"],
	["toggleMaximize", "Maximize", "M2.5 2.5h7v7h-7z"],
	["close", "Close", "M2.5 2.5l7 7m0-7-7 7"],
] as const;

/* Minimize, maximize and close for Windows and Linux, where the native title bar is hidden. */
export const WindowControls = () => (
	<div className="electrobun-webkit-app-region-no-drag pointer-events-auto absolute top-0 right-0 z-40 flex h-8">
		{CONTROLS.map(([control, label, path]) => (
			<button
				key={control}
				type="button"
				aria-label={label}
				title={label}
				onClick={() => void api.windowControl(control)}
				className={cn("grid w-[46px] place-items-center text-dim outline-offset-[-2px]", {
					"hover:bg-[#c42b1c] hover:text-white": control === "close",
					"hover:bg-muted hover:text-text": control !== "close",
				})}
			>
				<svg
					viewBox="0 0 12 12"
					aria-hidden
					className="size-3"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.2"
				>
					<path d={path} />
				</svg>
			</button>
		))}
	</div>
);

/* Distances from the top of the window, in pixels. */
const REVEAL = 14;
const HEIGHT = 32;

/* The window buttons slide in over the page when the pointer reaches the top edge, so the
   page can use the full height. A CSS hover can't do this: once the strip is a drag region,
   Windows stops sending the page any pointer events from it. */
export const WindowStrip = () => {
	const [shown, setShown] = useState(false);
	const handleRef = (strip: HTMLDivElement | null) => {
		if (!strip) return;
		let hiding: ReturnType<typeof setTimeout> | undefined;
		const handleHide = () => setShown(false);
		const handleMove = ({ clientX, clientY }: PointerEvent) => {
			const over = clientX >= strip.getBoundingClientRect().left && clientY <= HEIGHT;
			if (!over) {
				hiding ??= setTimeout(handleHide, 250);
				return;
			}
			clearTimeout(hiding);
			hiding = undefined;
			if (clientY <= REVEAL) setShown(true);
		};
		window.addEventListener("pointermove", handleMove, { passive: true });
		window.addEventListener("blur", handleHide);
		return () => {
			clearTimeout(hiding);
			window.removeEventListener("pointermove", handleMove);
			window.removeEventListener("blur", handleHide);
		};
	};
	return (
		<div
			ref={handleRef}
			data-shown={shown ? "" : undefined}
			// Reaching a button with the keyboard shows the strip too.
			onFocus={(event) => event.target.matches(":focus-visible") && setShown(true)}
			onBlur={() => setShown(false)}
			className={cn(
				"peer pointer-events-none absolute inset-x-0 top-0 z-40 h-8 opacity-0 transition-opacity duration-150 data-shown:pointer-events-auto data-shown:opacity-100 not-data-shown:*:pointer-events-none",
				{ "electrobun-webkit-app-region-drag": shown },
			)}
		>
			<WindowControls />
		</div>
	);
};
