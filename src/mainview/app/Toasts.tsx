import { dismissToast, useToasts } from "../lib/store";
import { cx } from "../lib/cx";
import { Icon } from "../ui/kit";

export const Toasts = () => {
	const toasts = useToasts();
	return (
		<div
			aria-live="polite"
			className="pointer-events-none fixed right-5 bottom-5 z-[60] grid w-[min(380px,calc(100vw-40px))] gap-2"
		>
			{toasts.map((toast) => (
				<div
					key={toast.id}
					role={toast.kind === "error" ? "alert" : "status"}
					className={cx(
						"pointer-events-auto flex animate-rise items-start gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-sm shadow-2xl backdrop-blur-2xl",
						{ "text-bad": toast.kind === "error" },
					)}
				>
					<Icon
						name={
							toast.kind === "error" ? "warn" : toast.kind === "ok" ? "check" : "bell"
						}
						className="mt-0.5 size-4"
					/>
					<span className="min-w-0 flex-1 text-text">{toast.text}</span>
					<button
						type="button"
						aria-label="Dismiss"
						onClick={() => dismissToast(toast.id)}
						className="-mr-1 grid size-6 place-items-center rounded-md text-dim hover:bg-muted"
					>
						<Icon name="x" className="size-3.5" />
					</button>
				</div>
			))}
		</div>
	);
};
