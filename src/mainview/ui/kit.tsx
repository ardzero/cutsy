import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { Switch as SdkSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import {
	Select as SdkSelect,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@ui-sdk/react/select";
import { Input as SdkInput } from "@ui-sdk/react/input";
import { Textarea as SdkTextarea } from "@ui-sdk/react/textarea";
import {
	Slider as SdkSlider,
	SliderControl,
	SliderIndicator,
	SliderThumb,
	SliderTrack,
} from "@ui-sdk/react/slider";
import { Fragment, type ComponentProps, type ReactNode } from "react";
import icons from "../../../assets/icons.json";
import { cn } from "cn";

export type IconName = keyof typeof icons;

/* Solar Bold Duotone icons. Add one by copying its body from Iconify (`solar:<name>-bold-duotone`)
   into assets/icons.json without its fill attributes. */
export const Icon = ({
	name,
	className = "size-[17px]",
}: {
	name: IconName;
	className?: string;
}) => (
	// Static Solar paths (CC BY 4.0) plus GitHub's mark, never user or AI input.
	<svg
		viewBox="0 0 24 24"
		aria-hidden="true"
		className={cn("flex-none fill-current", className)}
		dangerouslySetInnerHTML={{ __html: icons[name] }}
	/>
);

type Variant = "default" | "primary" | "ghost" | "danger" | "quiet";
type Size = "sm" | "md" | "lg";
const variantClass: Record<Variant, string> = {
	default: "border border-line bg-muted text-text hover:bg-strong",
	primary: "border border-transparent bg-fg text-ink hover:opacity-85",
	ghost:
		"border border-transparent bg-transparent text-dim hover:bg-muted hover:text-text",
	danger: "border border-line bg-muted text-bad hover:bg-strong",
	quiet:
		"border border-transparent bg-transparent text-text underline-offset-4 hover:underline",
};
const sizeClass: Record<Size, string> = {
	sm: "h-8 gap-1.5 rounded-lg px-3 text-[13px]",
	md: "h-9 gap-2 rounded-[10px] px-3.5 text-sm",
	lg: "h-11 gap-2 rounded-xl px-5 text-[15px]",
};
export const buttonClass = (variant: Variant = "default", size: Size = "md") =>
	cn(
		"inline-flex items-center justify-center font-medium whitespace-nowrap transition-[background-color,opacity,color] select-none disabled:pointer-events-none disabled:opacity-45 data-disabled:pointer-events-none data-disabled:opacity-45 [&_svg]:size-4",
		variantClass[variant],
		sizeClass[size],
	);

export type ButtonProps = Omit<ComponentProps<typeof SdkButton>, "children"> & {
	children?: ReactNode;
	variant?: Variant;
	size?: Size;
	icon?: IconName;
};
export const Button = ({
	variant = "default",
	size = "md",
	icon,
	className,
	children,
	...props
}: ButtonProps) => (
	<SdkButton className={cn(buttonClass(variant, size), className as string)} {...props}>
		{icon && <Icon name={icon} />}
		{children}
	</SdkButton>
);

export const IconButton = ({
	icon,
	label,
	className,
	...props
}: Omit<ComponentProps<typeof SdkButton>, "children"> & {
	icon: IconName;
	label: string;
}) => (
	<SdkButton
		aria-label={label}
		title={label}
		className={cn(
			"grid size-9 flex-none place-items-center rounded-[10px] text-dim transition-colors hover:bg-muted hover:text-text disabled:opacity-45 data-disabled:opacity-45",
			className as string,
		)}
		{...props}
	>
		<Icon name={icon} />
	</SdkButton>
);

export const Pill = ({
	children,
	className,
	tone = "default",
}: {
	children: ReactNode;
	className?: string;
	tone?: "default" | "solid" | "outline";
}) => (
	<span
		className={cn(
			"inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
			{
				"bg-muted text-dim": tone === "default",
				"bg-fg text-ink": tone === "solid",
				"border border-line-2 text-dim": tone === "outline",
			},
			className,
		)}
	>
		{children}
	</span>
);

export const LiveDot = ({ className }: { className?: string }) => (
	<span
		aria-hidden="true"
		className={cn("size-2 flex-none animate-pulse-dot rounded-full bg-fg", className)}
	/>
);

export const Spinner = ({ className }: { className?: string }) => (
	<output
		aria-label="Loading"
		className={cn(
			"inline-block size-4 flex-none animate-spin-slow rounded-full border-2 border-line-2 border-t-fg",
			className,
		)}
	/>
);

export const Skeleton = ({ className }: { className?: string }) => (
	<div
		aria-hidden="true"
		className={cn("animate-shimmer rounded-xl bg-muted", className)}
	/>
);

/* A line of text that hasn't arrived. Give it the real text's size, so nothing moves when it does. */
export const SkeletonText = ({ className }: { className?: string }) => (
	<div className={cn("flex h-[1lh] items-center", className)}>
		<Skeleton className="h-[0.75em] w-full rounded-full bg-strong" />
	</div>
);

/* Repeats a placeholder while data from the internet loads. Data on this computer arrives in
   a few milliseconds, so its screens show nothing until then instead. */
export const Skeletons = ({
	label,
	count = 1,
	className,
	children,
}: {
	label: string;
	count?: number;
	className?: string;
	children: ReactNode;
}) => (
	<output aria-label={label} className={cn("block", className)}>
		{Array.from({ length: count }, (_, index) => (
			<Fragment key={index}>{children}</Fragment>
		))}
	</output>
);

export const Card = ({ children, className, ...props }: ComponentProps<"div">) => (
	<div className={cn("rounded-2xl border border-line bg-muted", className)} {...props}>
		{children}
	</div>
);

/* The shared page column, so every screen lines up with the top bar. */
export const Page = ({ children, className }: ComponentProps<"div">) => (
	<div className={cn("mx-auto w-full max-w-[1180px] px-7 pt-5 pb-14", className)}>
		{children}
	</div>
);

export const Empty = ({
	icon,
	title,
	children,
	action,
	className,
}: {
	icon?: IconName;
	title: string;
	children?: ReactNode;
	action?: ReactNode;
	className?: string;
}) => (
	<div
		className={cn(
			"grid justify-items-center gap-2 rounded-2xl border border-dashed border-line-2 px-6 py-12 text-center",
			className,
		)}
	>
		{icon && <Icon name={icon} className="mb-1 size-7 text-dim" />}
		<h3 className="text-[15px] font-semibold">{title}</h3>
		{children && <p className="max-w-md text-[13px] text-dim">{children}</p>}
		{action && <div className="mt-2">{action}</div>}
	</div>
);

export const SectionHead = ({
	title,
	sub,
	children,
	live,
}: {
	title: string;
	sub?: string;
	children?: ReactNode;
	live?: boolean;
}) => (
	<div className="mb-3.5 flex flex-wrap items-end justify-between gap-3">
		<div className="min-w-0">
			<h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
				{live && <LiveDot />}
				{title}
			</h3>
			{sub && <p className="mt-0.5 text-[13px] text-dim">{sub}</p>}
		</div>
		{children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
	</div>
);

export const inputClass =
	"h-10 w-full min-w-0 rounded-[10px] border border-line bg-muted px-3 text-sm text-text outline-none placeholder:text-faint focus:border-fg/60 focus:ring-2 focus:ring-line disabled:opacity-50";

export const TextInput = ({ className, ...props }: ComponentProps<typeof SdkInput>) => (
	<SdkInput className={cn(inputClass, className as string)} {...props} />
);

export const TextArea = ({ className, ...props }: ComponentProps<typeof SdkTextarea>) => (
	<SdkTextarea
		className={cn(
			inputClass,
			"h-auto min-h-24 py-2.5 leading-relaxed",
			className as string,
		)}
		{...props}
	/>
);

export const FieldRow = ({
	label,
	help,
	extra,
	className,
	children,
	htmlFor,
}: {
	label: string;
	help?: ReactNode;
	extra?: ReactNode;
	className?: string;
	children: ReactNode;
	htmlFor?: string;
}) => (
	<div className={cn("grid content-start gap-1.5", className)}>
		<label htmlFor={htmlFor} className="flex items-center gap-2 text-[13px] font-medium">
			{label}
			{extra}
		</label>
		{children}
		{help && <p className="text-xs text-dim">{help}</p>}
	</div>
);

export const FormSection = ({
	title,
	help,
	children,
}: {
	title: string;
	help?: ReactNode;
	children: ReactNode;
}) => (
	<Card className="grid gap-4 p-5">
		<div>
			<h2 className="text-[15px] font-semibold">{title}</h2>
			{help && <p className="mt-1 max-w-2xl text-xs text-dim">{help}</p>}
		</div>
		{children}
	</Card>
);

export const Toggle = ({
	label,
	checked,
	onChange,
	help,
	disabled,
}: {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
	help?: ReactNode;
	disabled?: boolean;
}) => (
	<label className="flex items-start justify-between gap-4 py-1">
		<span className="grid gap-0.5">
			<span className="text-sm font-medium">{label}</span>
			{help && <span className="text-xs text-dim">{help}</span>}
		</span>
		<SdkSwitch
			checked={checked}
			onCheckedChange={onChange}
			disabled={disabled}
			className="relative mt-0.5 inline-flex h-6 w-10 flex-none items-center rounded-full bg-strong p-0.5 transition-colors data-checked:bg-fg data-disabled:opacity-45"
		>
			<SwitchThumb className="size-5 rounded-full bg-fg shadow transition-transform data-checked:translate-x-4 data-checked:bg-ink" />
		</SdkSwitch>
	</label>
);

export type Option = { value: string; label: string; disabled?: boolean };
export const Select = ({
	value,
	onChange,
	options,
	label,
	className,
	disabled,
}: {
	value: string;
	onChange: (value: string) => void;
	options: Option[];
	label: string;
	className?: string;
	disabled?: boolean;
}) => (
	<SdkSelect
		value={value}
		onValueChange={(next) => onChange(String(next ?? ""))}
		disabled={disabled}
	>
		<SelectTrigger
			aria-label={label}
			className={cn(
				inputClass.replace("w-full ", ""),
				"inline-flex items-center justify-between gap-2 text-left",
				className ?? "w-full",
			)}
		>
			<SelectValue />
			<Icon name="caret" className="size-3.5 text-dim" />
		</SelectTrigger>
		<SelectContent className="glass z-50 flex max-h-(--available-height) min-w-(--anchor-width) flex-col overflow-visible rounded-xl border border-line bg-transparent p-0 shadow-2xl">
			<div className="min-h-0 overflow-auto p-1">
				{options.map((option) => (
					<SelectItem
						key={option.value}
						value={option.value}
						disabled={option.disabled}
						className="flex h-9 items-center rounded-lg px-2.5 text-sm data-disabled:opacity-45 data-highlighted:bg-muted data-selected:font-semibold"
					>
						{option.label}
					</SelectItem>
				))}
			</div>
		</SelectContent>
	</SdkSelect>
);

export const Range = ({
	value,
	onChange,
	onCommit,
	min,
	max,
	step = 1,
	label,
}: {
	value: number;
	onChange: (value: number) => void;
	onCommit?: (value: number) => void;
	min: number;
	max: number;
	step?: number;
	label: string;
}) => (
	<SdkSlider
		value={value}
		min={min}
		max={max}
		step={step}
		onValueCommit={(next) =>
			onCommit?.(Array.isArray(next) ? next[0]! : (next as number))
		}
		onValueChange={(next) => onChange(Array.isArray(next) ? next[0]! : (next as number))}
		className="w-full"
	>
		<SliderControl className="flex h-6 items-center">
			<SliderTrack className="relative h-1 w-full rounded-full bg-strong">
				<SliderIndicator className="h-full rounded-full bg-fg" />
				<SliderThumb
					aria-label={label}
					className="size-4 rounded-full border border-line-2 bg-fg shadow has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-fg"
				/>
			</SliderTrack>
		</SliderControl>
	</SdkSlider>
);

export const Segmented = <T extends string>({
	value,
	onChange,
	items,
	label,
	className,
}: {
	value: T;
	onChange: (value: T) => void;
	items: readonly { value: T; label: string; icon?: IconName; disabled?: boolean }[];
	label: string;
	className?: string;
}) => (
	<RadioGroup
		value={value}
		onValueChange={(next) => {
			const item = items.find((item) => item.value === next);
			if (item) onChange(item.value);
		}}
		aria-label={label}
		className={cn(
			"inline-flex w-fit max-w-full flex-row flex-wrap gap-0.5 rounded-[10px] bg-muted p-0.5",
			className,
		)}
	>
		{items.map((item) => (
			<Radio
				value={item.value}
				key={item.value}
				disabled={item.disabled}
				className={cn(
					"inline-flex h-8 w-auto shrink-0 border-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-dim hover:text-text disabled:opacity-45",
					{ "bg-fg text-ink! hover:text-ink": value === item.value },
				)}
			>
				{item.icon && <Icon name={item.icon} className="size-4" />}
				{item.label}
			</Radio>
		))}
	</RadioGroup>
);

export const Avatar = ({
	name,
	src,
	className = "size-[26px] text-[11px]",
}: {
	name: string;
	src?: string;
	className?: string;
}) =>
	src ? (
		<img
			src={src}
			alt=""
			loading="lazy"
			className={cn("flex-none rounded-full bg-muted object-cover", className)}
		/>
	) : (
		<span
			aria-hidden="true"
			className={cn(
				"grid flex-none place-items-center rounded-full bg-strong font-bold text-text",
				className,
			)}
		>
			{(name || "?").slice(0, 1).toUpperCase()}
		</span>
	);

/* `onReset` shows a Reset button beside the value; pass it only while the value is not the default. */
export const SliderRow = ({
	label,
	text,
	onReset,
	...props
}: ComponentProps<typeof Range> & { text: string; onReset?: () => void }) => (
	<div className="grid gap-1.5">
		<div className="flex items-center gap-3 text-sm">
			<span className="mr-auto font-medium">{label}</span>
			{onReset && (
				<button
					type="button"
					onClick={onReset}
					aria-label={`Reset ${label.toLowerCase()}`}
					className="text-xs text-dim underline-offset-4 hover:text-text hover:underline"
				>
					Reset
				</button>
			)}
			<span className="text-dim tabular-nums">{text}</span>
		</div>
		<Range label={label} {...props} />
	</div>
);

export const Chip = ({
	active,
	disabled,
	onClick,
	children,
}: {
	active: boolean;
	disabled?: boolean;
	onClick: () => void;
	children: ReactNode;
}) => (
	<button
		type="button"
		aria-pressed={active}
		disabled={disabled}
		onClick={onClick}
		className={cn(
			"h-8 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-45",
			active
				? "border-fg bg-fg text-ink"
				: "border-line text-dim hover:bg-muted hover:text-text",
		)}
	>
		{children}
	</button>
);

export const SearchInput = ({
	label,
	className,
	...props
}: ComponentProps<"input"> & { label: string }) => (
	<label
		className={cn(
			"flex h-10 flex-1 items-center gap-2 rounded-full border border-line bg-muted px-4 focus-within:border-fg/60 focus-within:ring-2 focus-within:ring-line",
			className,
		)}
	>
		<Icon name="search" className="size-4 text-dim" />
		<input
			type="search"
			autoComplete="off"
			aria-label={label}
			className="h-full flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
			{...props}
		/>
	</label>
);
