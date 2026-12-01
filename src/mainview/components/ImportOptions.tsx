import {
	SegmentedControl,
	SegmentedControlIndicator,
	SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { LibraryIcon } from "./LibraryIcon";
import { useState } from "react";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import {
	NumberInput,
	NumberInputGroup,
	NumberInputControl,
	NumberInputDecrement,
	NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import { Input, Textarea, Choice } from "./controls";
import { optionsSchema } from "../../shared/model";
import languages from "../../../assets/reference-caption-languages.json";

const defaults = {
	language: "en",
	captionLanguage: "auto",
	count: 6 as number | null,
	minimum: 15 as number | null,
	maximum: 60 as number | null,
	hook: "",
	description: "",
	captions: true,
	from: "",
	to: "",
};
export function useImportOptions() {
	const [values, setValues] = useState(defaults);
	function set<K extends keyof typeof defaults>(key: K, value: (typeof defaults)[K]) {
		setValues((previous) => ({ ...previous, [key]: value }));
	}
	function options(extra: Record<string, unknown>) {
		const parsed = optionsSchema.parse({
			...extra,
			language: values.language,
			captionLanguage: values.captionLanguage,
			minLength: values.minimum ?? 15,
			maxLength: values.maximum ?? 60,
			maxClips: values.count ?? 6,
			hookText: values.hook,
			descriptionText: values.description,
			captions: values.captions,
			rangeStart: values.from.trim() ? Number(values.from) * 60 : null,
			rangeEnd: values.to.trim() ? Number(values.to) * 60 : null,
		});
		return { ...parsed, style: { ...parsed.style, captions: values.captions } };
	}
	return { values, set, options };
}
function Stepper({
	label,
	value,
	onChange,
	min,
	max,
	step = 1,
	unit,
}: {
	label: string;
	value: number | null;
	onChange: (value: number | null) => void;
	min: number;
	max: number;
	step?: number;
	unit?: string;
}) {
	return (
		<Field className="nstep">
			<FieldLabel>{label}</FieldLabel>
			<NumberInput value={value} onValueChange={onChange} min={min} max={max} step={step}>
				<NumberInputGroup className="ctl">
					<NumberInputDecrement aria-label={`Decrease ${label}`} />
					<NumberInputControl />
					{unit && <span className="unit">{unit}</span>}
					<NumberInputIncrement aria-label={`Increase ${label}`} />
				</NumberInputGroup>
			</NumberInput>
		</Field>
	);
}
export function ImportOptions({
	form,
	arabicReady = false,
}: {
	form: ReturnType<typeof useImportOptions>;
	arabicReady?: boolean;
}) {
	const { values, set } = form;
	return (
		<div className="og composer-options">
			<div className="ob">
				<Field>
					<FieldLabel>Spoken language</FieldLabel>
					<SegmentedControl
						className="seg"
						value={values.language}
						onValueChange={(value) => {
							if (value) set("language", String(value));
						}}
					>
						<SegmentedControlIndicator />
						<SegmentedControlItem value="en">
							English<small>Default</small>
						</SegmentedControlItem>
						<SegmentedControlItem value="ar">
							Arabic · العربية<small>{arabicReady ? "Ready" : "Adds 107 MB once"}</small>
						</SegmentedControlItem>
					</SegmentedControl>
				</Field>
			</div>
			<div className="ob wide">
				<div className="ot">Clips</div>
				<div className="nsteps">
					<Stepper
						label="How many"
						value={values.count}
						onChange={(value) => set("count", value)}
						min={1}
						max={20}
					/>
					<Stepper
						label="Shortest"
						unit="s"
						value={values.minimum}
						onChange={(value) => set("minimum", value)}
						min={5}
						max={120}
						step={5}
					/>
					<Stepper
						label="Longest"
						unit="s"
						value={values.maximum}
						onChange={(value) => set("maximum", value)}
						min={10}
						max={180}
						step={5}
					/>
				</div>
			</div>
			<div className="ob wide">
				<Field>
					<FieldLabel>Big text on every clip (optional)</FieldLabel>
					<Input
						value={values.hook}
						onValueChange={(value) => set("hook", value)}
						maxLength={60}
						autoComplete="off"
						placeholder="Left empty, the AI writes a different one for each clip"
					/>
				</Field>
			</div>
			<div className="ob wide">
				<Field>
					<FieldLabel>Description for every clip (optional)</FieldLabel>
					<Textarea
						value={values.description}
						onValueChange={(value) => set("description", value)}
						rows={3}
						maxLength={2000}
						placeholder="Left empty, the AI writes a different one for each clip. Write it once here and it is the description of every clip, exactly as typed."
					/>
				</Field>
			</div>
			<div className="ob">
				<div className="ot cap-head">
					<span>Captions</span>
					<label>
						<Checkbox
							checked={values.captions}
							onCheckedChange={(checked) => set("captions", checked === true)}
						>
							<CheckboxIndicator aria-hidden="true" />
						</Checkbox>
						Generate captions
					</label>
				</div>
			</div>
			<div className="ob">
				<div className="ot">Part of the video</div>
				<div className="range">
					<label>
						From
						<Input
							type="number"
							min={0}
							step="any"
							value={values.from}
							onValueChange={(value) => set("from", value)}
							placeholder="start"
							aria-label="From minute"
						/>
						<span>min</span>
					</label>
					<LibraryIcon name="arrowr" />
					<label>
						To
						<Input
							type="number"
							min={0}
							step="any"
							value={values.to}
							onValueChange={(value) => set("to", value)}
							placeholder="end"
							aria-label="Up to minute"
						/>
						<span>min</span>
					</label>
				</div>
			</div>
			<div className="ob">
				<Choice
					label="Caption language"
					value={values.captionLanguage}
					onChange={(value) => set("captionLanguage", value)}
					items={[["auto", "Auto (as spoken)"], ...Object.entries(languages.CAP_LANGS)]}
				/>
			</div>
		</div>
	);
}
