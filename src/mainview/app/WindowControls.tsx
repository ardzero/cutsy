import { api } from "../lib/api";
import { IS_MAC } from "./CommandPalette";

const CONTROLS = [
	["minimize", "Minimize", "M2 6h8"],
	["toggleMaximize", "Maximize", "M2.5 2.5h7v7h-7z"],
	["close", "Close", "M2.5 2.5l7 7m0-7-7 7"],
] as const;

/* Minimize, maximize and close for Windows and Linux, where the native title bar is hidden. macOS keeps its traffic lights. */
export const WindowControls = () =>
	IS_MAC ? null : (
		<div className="electrobun-webkit-app-region-no-drag absolute top-0 right-1.5 z-30 flex h-11 items-center gap-0.5">
			{CONTROLS.map(([control, label, path]) => (
				<button
					key={control}
					type="button"
					aria-label={label}
					title={label}
					onClick={() => void api.windowControl(control)}
					className={
						control === "close"
							? "grid h-8 w-10 place-items-center rounded-lg text-dim hover:bg-[#c42b1c] hover:text-white"
							: "grid h-8 w-10 place-items-center rounded-lg text-dim hover:bg-muted hover:text-text"
					}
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
