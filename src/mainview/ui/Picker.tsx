import { Select, SelectContent, SelectItem, SelectTrigger } from "@ui-sdk/react/select";
import type { ReactNode } from "react";
import { cn } from "cn";
import { Icon } from "./kit";

export type PickerItem = {
	value: string;
	label: string;
	leading?: ReactNode;
	hint?: string;
};

/* A chip that opens a list, used by the composer for streamer, style and campaign. */
export const Picker = ({
	value,
	onChange,
	items,
	label,
	className,
	disabled,
}: {
	value: string;
	onChange: (value: string) => void;
	items: PickerItem[];
	label: string;
	className?: string;
	disabled?: boolean;
}) => {
	const current = items.find((item) => item.value === value) ?? items[0];
	if (!current) return null;
	return (
		<Select
			value={current.value}
			onValueChange={(next) => onChange(String(next ?? ""))}
			disabled={disabled}
		>
			<SelectTrigger
				aria-label={label}
				title={label}
				className={cn(
					"inline-flex h-9 max-w-[220px] min-w-0 items-center gap-2 rounded-full px-2.5 text-[13px] font-medium text-text hover:bg-muted data-disabled:opacity-45 data-open:bg-muted",
					className,
				)}
			>
				{current.leading}
				<span className="truncate">{current.label}</span>
				<Icon name="caret" className="size-3.5 text-dim" />
			</SelectTrigger>
			<SelectContent className="glass z-50 flex max-h-[min(360px,var(--available-height))] min-w-[220px] flex-col overflow-visible rounded-xl border border-line bg-transparent p-0 text-text shadow-2xl">
				<div className="min-h-0 overflow-auto p-1">
					{items.map((item) => (
						<SelectItem
							key={item.value}
							value={item.value}
							className="group/item flex min-h-10 cursor-default items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] data-highlighted:bg-muted"
						>
							{item.leading}
							<span className="grid min-w-0 flex-1">
								<span className="truncate">{item.label}</span>
								{item.hint && <small className="text-[11px] text-dim">{item.hint}</small>}
							</span>
							<Icon
								name="check"
								className="size-3.5 opacity-0 group-data-selected/item:opacity-100"
							/>
						</SelectItem>
					))}
				</div>
			</SelectContent>
		</Select>
	);
};
