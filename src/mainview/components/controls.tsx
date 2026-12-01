import { Field, FieldLabel, FieldDescription } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@ui-sdk/react/select";
import type { ReactNode } from "react";
export { Button } from "@ui-sdk/react/button";
export { Input } from "@ui-sdk/react/input";
export { Textarea } from "@ui-sdk/react/textarea";
export function TextField({
	label,
	value,
	onChange,
	type = "text",
	description,
	placeholder,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	type?: string;
	description?: string;
	placeholder?: string;
}) {
	return (
		<Field>
			<FieldLabel>{label}</FieldLabel>
			<Input
				type={type}
				value={value}
				onValueChange={onChange}
				placeholder={placeholder}
				data-agent-secret={type === "password" ? true : undefined}
			/>
			{description && <FieldDescription>{description}</FieldDescription>}
		</Field>
	);
}
export function Choice({
	label,
	value,
	onChange,
	items,
	leading,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	items: readonly (readonly [string, string])[];
	leading?: ReactNode;
}) {
	return (
		<Field>
			<FieldLabel>{label}</FieldLabel>
			<Select
				value={value}
				onValueChange={(next) => {
					if (next !== null) onChange(String(next));
				}}
			>
				<SelectTrigger className="field-select">
					{leading}
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{items.map(([key, name]) => (
						<SelectItem key={key} value={key}>
							{name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</Field>
	);
}
export function Empty({
	title,
	children,
	action,
}: {
	title: string;
	children: ReactNode;
	action?: ReactNode;
}) {
	return (
		<div className="empty">
			<div className="empty-symbol" aria-hidden="true">
				✂
			</div>
			<h2>{title}</h2>
			<p>{children}</p>
			{action}
		</div>
	);
}
export const formatDuration = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
