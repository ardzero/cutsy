import {
	DialogContent,
	DialogTitle,
	DialogDescription,
	DialogClose,
} from "@ui-sdk/react/dialog";
import type { ReactNode } from "react";
export function DialogFrame({
	title,
	description,
	children,
	footer,
	className = "",
}: {
	title: string;
	description?: string;
	children: ReactNode;
	footer?: ReactNode;
	className?: string;
}) {
	return (
		<DialogContent className={`dialog-panel ${className}`} initialFocus="content">
			<header className="dialog-header">
				<div>
					<DialogTitle>{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
				</div>
				<DialogClose className="dialog-close" aria-label={`Close ${title}`}>
					<svg
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.8"
						aria-hidden="true"
					>
						<path d="m6 6 12 12M18 6 6 18" />
					</svg>
				</DialogClose>
			</header>
			<div className="dialog-body">{children}</div>
			{footer && <footer className="dialog-footer">{footer}</footer>}
		</DialogContent>
	);
}
