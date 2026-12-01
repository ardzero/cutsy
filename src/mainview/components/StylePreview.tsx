import { useCallback, useRef, useState } from "react";
import { api } from "../lib/api";
import { Button } from "./controls";
import type { Look } from "../../shared/templates";

let previewSequence = 0;
let previewQueue: Promise<unknown> = Promise.resolve();
export const StylePreview = ({ look }: { look: Look }) => {
	const active = useRef(false);
	const [url, setUrl] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [rendered, setRendered] = useState("");
	const signature = JSON.stringify(look);
	const [id] = useState(() => `ui-${Date.now()}-${++previewSequence}`);
	const handleRender = async () => {
		setBusy(true);
		setError("");
		try {
			const pending = previewQueue.then(() =>
				active.current
					? api.action({ type: "templatePreview", id, look, duration: 3 })
					: undefined,
			);
			previewQueue = pending.catch(() => {});
			await pending;
			if (!active.current) return;
			setUrl(`${await api.styleUrl(`preview-${id}`)}?v=${Date.now()}`);
			setRendered(signature);
		} catch (cause) {
			setError(String(cause));
		} finally {
			setBusy(false);
		}
	};
	const handleMount = useCallback((node: HTMLDivElement | null) => {
		if (!node) return;
		active.current = true;
		void handleRender();
		return () => {
			active.current = false;
		};
	}, []);
	return (
		<div ref={handleMount} className="space-y-3">
			<div className="relative mx-auto aspect-[9/16] max-h-[58vh] overflow-hidden rounded-xl bg-black">
				{url ? (
					<video
						src={url}
						autoPlay
						muted
						loop
						playsInline
						controls
						aria-label="Style preview"
						className="h-full w-full object-contain"
					/>
				) : (
					<p className="absolute inset-0 grid place-items-center p-4 text-center text-white">
						{busy ? "Making preview…" : "Preview unavailable"}
					</p>
				)}
			</div>
			{error && (
				<div className="space-y-2">
					<p role="alert">{error}</p>
					{error.includes("Install ffmpeg") && (
						<Button
							className="btn"
							disabled={busy}
							onClick={async () => {
								setBusy(true);
								try {
									await api.action({ type: "setupTools" });
									await handleRender();
								} catch (cause) {
									setError(String(cause));
								} finally {
									setBusy(false);
								}
							}}
						>
							Install preview tools
						</Button>
					)}
				</div>
			)}
			<Button className="btn w-full" disabled={busy} onClick={() => void handleRender()}>
				{busy
					? "Making preview…"
					: rendered !== signature
						? "Preview changes"
						: "Refresh preview"}
			</Button>
		</div>
	);
};
