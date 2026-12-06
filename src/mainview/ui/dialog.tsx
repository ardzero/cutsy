import {
	Dialog,
	DialogBackdrop,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@ui-sdk/react/dialog";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, Icon, TextInput } from "./kit";
import { cx } from "../lib/cx";

export const Modal = ({
	open,
	onOpenChange,
	title,
	description,
	children,
	footer,
	size = "md",
	className,
	flush = false,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: ReactNode;
	children?: ReactNode;
	footer?: ReactNode;
	size?: "sm" | "md" | "lg" | "xl";
	className?: string;
	// Flush bodies fill the dialog edge to edge and manage their own scrolling.
	flush?: boolean;
}) => (
	<Dialog open={open} onOpenChange={onOpenChange}>
		<DialogBackdrop className="fixed inset-0 z-40 bg-scrim backdrop-blur-[2px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
		<DialogContent
			initialFocus="content"
			className={cx(
				"fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-72px)] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-line bg-panel text-text shadow-2xl backdrop-blur-2xl transition-[opacity,scale] duration-150 outline-none data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0",
				{
					"max-w-[420px]": size === "sm",
					"max-w-[560px]": size === "md",
					"max-w-[760px]": size === "lg",
					"max-w-[1100px]": size === "xl",
				},
				className,
			)}
		>
			<header className="flex items-start gap-3 px-6 pt-5 pb-3">
				<div className="min-w-0 flex-1">
					<DialogTitle className="text-[17px] font-semibold tracking-tight">
						{title}
					</DialogTitle>
					{description && (
						<DialogDescription className="mt-1 text-[13px] text-dim">
							{description}
						</DialogDescription>
					)}
				</div>
				<DialogClose
					aria-label={`Close ${title}`}
					className="-mt-1 -mr-2 grid size-8 place-items-center rounded-lg text-dim hover:bg-muted hover:text-text"
				>
					<Icon name="x" className="size-4" />
				</DialogClose>
			</header>
			{children && (
				<div
					className={cx("min-h-0 flex-1", {
						"overflow-y-auto px-6 pb-5": !flush,
						"flex overflow-hidden border-t border-line": flush,
					})}
				>
					{children}
				</div>
			)}
			{footer && (
				<footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-3.5">
					{footer}
				</footer>
			)}
		</DialogContent>
	</Dialog>
);

/* A single app-wide confirmation dialog, opened with ask(). */
type AskRequest = {
	title: string;
	text: ReactNode;
	ok: string;
	danger: boolean;
	mustType?: string;
	checks?: { id: string; label: string; checked: boolean }[];
	resolve: (answer: AskAnswer) => void;
};
export type AskAnswer = { ok: boolean; checks: Record<string, boolean> };
let current: AskRequest | null = null;
const listeners = new Set<() => void>();
const setCurrent = (next: AskRequest | null) => {
	current = next;
	listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

export const askOptions = (
	options: Omit<AskRequest, "resolve" | "ok" | "danger"> & {
		ok?: string;
		danger?: boolean;
	},
) =>
	new Promise<AskAnswer>((resolve) => {
		current?.resolve({ ok: false, checks: {} });
		setCurrent({ ok: "Confirm", danger: false, ...options, resolve });
	});
export const ask = async (
	title: string,
	text: ReactNode,
	ok = "Confirm",
	danger = false,
) => (await askOptions({ title, text, ok, danger })).ok;

export const AskHost = () => {
	const request = useSyncExternalStore(
		subscribe,
		() => current,
		() => current,
	);
	return request ? (
		<AskDialog key={request.title + String(request.text)} request={request} />
	) : null;
};

const AskDialog = ({ request }: { request: AskRequest }) => {
	const [typed, setTyped] = useState("");
	const [checks, setChecks] = useState<Record<string, boolean>>(() =>
		Object.fromEntries((request.checks ?? []).map((check) => [check.id, check.checked])),
	);
	const finish = (ok: boolean) => {
		request.resolve({ ok, checks });
		setCurrent(null);
	};
	const handleOpenChange = (open: boolean) => {
		if (!open) finish(false);
	};
	const blocked = Boolean(request.mustType) && typed.trim() !== request.mustType;
	return (
		<Modal
			open
			onOpenChange={handleOpenChange}
			title={request.title}
			size="sm"
			footer={
				<>
					<Button variant="ghost" onClick={() => finish(false)}>
						Cancel
					</Button>
					<Button
						variant={request.danger ? "danger" : "primary"}
						disabled={blocked}
						onClick={() => finish(true)}
					>
						{request.ok}
					</Button>
				</>
			}
		>
			<div className="grid gap-3 text-sm text-dim">
				<div>{request.text}</div>
				{request.checks?.map((check) => (
					<label key={check.id} className="flex items-center gap-2.5 text-text">
						<input
							type="checkbox"
							className="size-4 accent-current"
							checked={checks[check.id] ?? false}
							onChange={(event) =>
								setChecks((value) => ({ ...value, [check.id]: event.target.checked }))
							}
						/>
						{check.label}
					</label>
				))}
				{request.mustType && (
					<TextInput
						aria-label={`Type ${request.mustType} to confirm`}
						placeholder={request.mustType}
						value={typed}
						onValueChange={setTyped}
					/>
				)}
			</div>
		</Modal>
	);
};
