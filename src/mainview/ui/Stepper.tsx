import { useState } from "react";
import {
	NumberInput,
	NumberInputControl,
	NumberInputDecrement,
	NumberInputGroup,
	NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import { Icon } from "./kit";

/* A labelled number field with minus and plus buttons. */
export const Stepper = ({
	label,
	value,
	onChange,
	min,
	max,
	step = 1,
	unit,
}: {
	label: string;
	value: number;
	onChange: (value: number) => void;
	min: number;
	max: number;
	step?: number;
	unit?: string;
}) => {
	const [empty, setEmpty] = useState(false);
	return (
		<div className="grid gap-1.5">
			<span className="text-xs text-dim">{label}</span>
			<NumberInput
				value={empty ? null : value}
				onValueChange={(next) => {
					setEmpty(next === null);
					if (next !== null) onChange(next);
				}}
				min={min}
				max={max}
				step={step}
			>
				<NumberInputGroup className="flex h-10 items-center rounded-[10px] border border-line bg-muted focus-within:border-fg/60">
					<NumberInputDecrement
						aria-label={`Fewer: ${label}`}
						className="grid h-full w-9 place-items-center text-dim hover:text-text"
					>
						<Icon name="minus" className="size-3.5" />
					</NumberInputDecrement>
					<NumberInputControl
						aria-label={label}
						onBlur={() => setEmpty(false)}
						className="w-full min-w-0 bg-transparent text-center text-sm font-semibold outline-none"
					/>
					{unit && <span className="-ml-1 text-xs text-dim">{unit}</span>}
					<NumberInputIncrement
						aria-label={`More: ${label}`}
						className="grid h-full w-9 place-items-center text-dim hover:text-text"
					>
						<Icon name="plus" className="size-3.5" />
					</NumberInputIncrement>
				</NumberInputGroup>
			</NumberInput>
		</div>
	);
};

export const ClipSteppers = ({
	values,
	onChange,
}: {
	values: readonly [number, number, number];
	onChange: (index: 0 | 1 | 2, value: number) => void;
}) => (
	<div className="grid grid-cols-3 gap-3">
		{(
			[
				["How many", 1, 20, 1, undefined],
				["Shortest", 5, 120, 5, "s"],
				["Longest", 10, 180, 5, "s"],
			] as const
		).map(([label, min, max, step, unit], index) => (
			<Stepper
				key={label}
				label={label}
				value={values[index]!}
				onChange={(value) => onChange(index as 0 | 1 | 2, value)}
				min={min}
				max={max}
				step={step}
				unit={unit}
			/>
		))}
	</div>
);
