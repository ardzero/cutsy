import type { PointerEvent, ReactNode } from "react";
import { cx } from "../../lib/cx";
import { Button, Range, Segmented, Toggle } from "../../ui/kit";
import { useTemplateCatalog } from "../../app/templates";
import { handleBoxDrag } from "../../lib/style-box-drag";
import { tplFit, tplGeo } from "../../lib/style-geometry";
import { CAP_PRESETS, HOOK_PRESETS, LAYOUT_PRESETS } from "../../lib/style-presets";
import type { Box, Caption, Heading, Look } from "../../../shared/templates";
import { BoxCorners, StylePreview, useStyleSample } from "./StylePreview";

export type EditorTab = "captions" | "heading" | "layout";
type Props = { look: Look; onChange: (look: Look) => void };

const COLORS = [
	"FFFFFF",
	"FFF000",
	"FFE600",
	"FF8B33",
	"FF3C3C",
	"FF2E63",
	"A78BFA",
	"6BD7FF",
	"4ADE80",
	"0E1014",
];
const CAM_AT: Record<"top" | "bottom" | "corner", Box> = {
	top: { x: 0, y: 0, w: 100, h: 40 },
	bottom: { x: 0, y: 60, w: 100, h: 40 },
	corner: { x: 4, y: 4, w: 44, h: 17 },
};
const WORD_COUNTS = ["1", "2", "3", "4", "5"] as const;

const same = (current: object, preset: object) =>
	Object.entries(preset).every(
		([key, value]) =>
			JSON.stringify((current as Record<string, unknown>)[key] ?? null) ===
			JSON.stringify(value ?? null),
	);
const sizeText = (value: number, small: number, medium: number) =>
	value < small ? "Small" : value < medium ? "Medium" : "Large";
const noneOr = (value: number, unit = "") => (value ? `${value}${unit}` : "None");

/* ---------- Small building blocks ---------- */

const Section = ({ title, children }: { title?: string; children: ReactNode }) => (
	<section className="grid gap-3 border-t border-line py-4 first:border-t-0 first:pt-0">
		{title && (
			<h4 className="text-xs font-semibold tracking-wide text-dim uppercase">{title}</h4>
		)}
		{children}
	</section>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
	<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
		<span className="text-sm font-medium">{label}</span>
		{children}
	</div>
);

const Tile = ({
	selected,
	label,
	onClick,
	children,
	className,
}: {
	selected: boolean;
	label: string;
	onClick: () => void;
	children: ReactNode;
	className?: string;
}) => (
	<button
		type="button"
		aria-pressed={selected}
		aria-label={label}
		title={label}
		onClick={onClick}
		className={cx(
			"grid min-w-0 gap-1.5 rounded-xl border border-line bg-muted p-1.5 text-left hover:border-line-2",
			{ "border-fg! ring-1 ring-fg": selected },
			className,
		)}
	>
		{children}
		<span className="truncate px-0.5 text-[12px] font-medium">{label}</span>
	</button>
);

const Swatches = ({
	label,
	value,
	onChange,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
}) => (
	<Row label={label}>
		<div
			className="flex flex-wrap items-center gap-1.5"
			role="radiogroup"
			aria-label={label}
		>
			{COLORS.map((color) => (
				<button
					key={color}
					type="button"
					// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- custom color swatch radio button
					role="radio"
					aria-checked={color === value}
					aria-label={`#${color}`}
					onClick={() => onChange(color)}
					className={cx("size-6 rounded-full border border-line-2", {
						"ring-2 ring-fg ring-offset-2 ring-offset-bg": color === value,
					})}
					style={{ background: `#${color}` }}
				/>
			))}
			<label
				title="Any colour"
				className={cx(
					"relative size-6 overflow-hidden rounded-full border border-line-2 bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]",
					{ "ring-2 ring-fg ring-offset-2 ring-offset-bg": !COLORS.includes(value) },
				)}
			>
				<input
					type="color"
					aria-label={`${label}: any colour`}
					value={`#${value}`}
					onChange={(event) => onChange(event.target.value.slice(1).toUpperCase())}
					className="absolute inset-0 cursor-default opacity-0"
				/>
			</label>
		</div>
	</Row>
);

const Slider = ({
	label,
	value,
	min,
	max,
	text,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	text: string;
	onChange: (value: number) => void;
}) => (
	<div className="grid gap-1.5">
		<div className="flex items-center justify-between text-sm">
			<span className="font-medium">{label}</span>
			<span className="text-dim tabular-nums">{text}</span>
		</div>
		<Range label={label} value={value} min={min} max={max} onChange={onChange} />
	</div>
);

const Place = ({ value, onAuto }: { value: number | null; onAuto: () => void }) => (
	<Row label="Place">
		<div className="flex items-center gap-2 text-sm">
			<span className="text-dim">
				{value == null ? "Automatic" : `${Math.round(value)}% down`}
			</span>
			{value != null && (
				<Button size="sm" variant="ghost" onClick={onAuto}>
					Automatic
				</Button>
			)}
		</div>
	</Row>
);

const Fonts = ({
	value,
	onChange,
}: {
	value: string;
	onChange: (font: string) => void;
}) => {
	const fonts = Object.keys(useTemplateCatalog().data?.fonts ?? {});
	return (
		<div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1.5">
			{fonts.map((font) => (
				<button
					key={font}
					type="button"
					aria-pressed={value === font}
					onClick={() => onChange(font)}
					className={cx(
						"h-10 truncate rounded-lg border border-line bg-muted px-2 text-[15px] hover:border-line-2",
						{ "border-fg! ring-1 ring-fg": value === font },
					)}
					style={{ fontFamily: `'pcf ${font}',sans-serif` }}
				>
					{font}
				</button>
			))}
		</div>
	);
};

const PresetGrid = ({ children }: { children: ReactNode }) => (
	<div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
		{children}
	</div>
);

const HeadingSample = ({ preset }: { preset: Partial<Heading> }) => {
	const blur = useStyleSample().data?.blur;
	return (
		<span
			className="grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-black bg-cover bg-center"
			style={{ backgroundImage: blur ? `url('${blur}')` : undefined }}
		>
			<span
				className="rounded-md px-2 py-1 text-[15px] [paint-order:stroke_fill]"
				style={{
					fontFamily: `'pcf ${preset.font}',sans-serif`,
					color: `#${preset.color}`,
					background: preset.bg ? `#${preset.bgc}` : undefined,
					WebkitTextStroke: preset.outline ? `${preset.outline / 3}px #000` : undefined,
				}}
			>
				He did it
			</span>
		</span>
	);
};

/* A part of the source video, drawn as a box on a picture of it. Boxes are shares (0 to 1). */
const SourcePicker = ({
	kind,
	box,
	look,
	label,
	onChange,
}: {
	kind: "cam" | "game";
	box: Box;
	look: Look;
	label: string;
	onChange: (box: Box) => void;
}) => {
	const picture = useStyleSample().data?.picture;
	const fit = tplFit(kind, look, box);
	const percent = { x: box.x * 100, y: box.y * 100, w: box.w * 100, h: box.h * 100 };
	const handleDrag = (event: PointerEvent<HTMLElement>) =>
		handleBoxDrag(
			event,
			percent,
			(next) =>
				onChange({ x: next.x / 100, y: next.y / 100, w: next.w / 100, h: next.h / 100 }),
			4,
			4,
		);
	return (
		<div className="grid gap-2">
			<p className="text-xs text-dim">
				Drag the box, pull its corners to fit. The dashed part is what the clip shows.
			</p>
			<div className="relative aspect-video overflow-hidden rounded-lg bg-black">
				{picture && <img src={picture} alt="" className="h-full w-full object-cover" />}
				<div
					onPointerDown={handleDrag}
					className="absolute cursor-move touch-none border-2 border-white bg-white/10"
					style={{
						left: `${percent.x}%`,
						top: `${percent.y}%`,
						width: `${percent.w}%`,
						height: `${percent.h}%`,
					}}
				>
					<i
						className="absolute border border-dashed border-white/80"
						style={{
							left: `${fit.x * 100}%`,
							top: `${fit.y * 100}%`,
							width: `${fit.w * 100}%`,
							height: `${fit.h * 100}%`,
						}}
					/>
					<b className="absolute top-1 left-1 rounded bg-black/70 px-1.5 text-[11px] text-white">
						{label}
					</b>
					<BoxCorners />
				</div>
			</div>
		</div>
	);
};

/* ---------- The three tabs ---------- */

const CaptionControls = ({ look, onChange }: Props) => {
	const catalog = useTemplateCatalog().data;
	const c = look.cap;
	const set = (patch: Partial<Caption>) => onChange({ ...look, cap: { ...c, ...patch } });
	const sampleOf = (patch: Partial<Caption>): Look => ({
		...look,
		cap: { ...c, ...patch, y: 50 },
		hook: { ...look.hook, show: false },
		layout: "crop",
		cam: null,
	});
	const showToggle = (
		<Toggle
			label="Show the captions"
			checked={c.show}
			onChange={(show) => set({ show })}
		/>
	);
	if (!c.show) return <Section>{showToggle}</Section>;
	return (
		<>
			<Section>{showToggle}</Section>
			<Section title="Presets">
				<PresetGrid>
					{CAP_PRESETS.map(([name, preset]) => (
						<Tile
							key={name}
							label={name}
							selected={same(c, preset)}
							onClick={() => set(preset)}
						>
							<StylePreview still look={sampleOf(preset)} className="rounded-lg" />
						</Tile>
					))}
				</PresetGrid>
			</Section>
			<Section title="Animation">
				<PresetGrid>
					{Object.entries(catalog?.anims ?? {}).map(([key, name]) => (
						<Tile
							key={key}
							label={name}
							selected={c.anim === key}
							onClick={() => set({ anim: key })}
						>
							<StylePreview
								still
								look={sampleOf({ anim: key, per: 2, size: Math.max(c.size, 150) })}
								className="rounded-lg"
							/>
						</Tile>
					))}
				</PresetGrid>
			</Section>
			<Section title="Font">
				<Fonts value={c.font} onChange={(font) => set({ font })} />
			</Section>
			<Section title="Colours">
				<Swatches label="Text" value={c.color} onChange={(color) => set({ color })} />
				{c.anim !== "none" && (
					<Swatches
						label={c.anim === "box" ? "Box" : "Word being said"}
						value={c.hi}
						onChange={(hi) => set({ hi })}
					/>
				)}
				<Swatches label="Key words" value={c.key} onChange={(key) => set({ key })} />
				<Toggle
					label="Background behind the words"
					checked={c.bg}
					onChange={(bg) => set({ bg })}
				/>
				{c.bg && (
					<Swatches
						label="Background colour"
						value={c.bgc}
						onChange={(bgc) => set({ bgc })}
					/>
				)}
			</Section>
			<Section title="Size and shape">
				<Slider
					label="Size"
					value={c.size}
					min={60}
					max={200}
					text={sizeText(c.size, 95, 140)}
					onChange={(size) => set({ size })}
				/>
				<Slider
					label="Outline"
					value={c.outline}
					min={0}
					max={14}
					text={noneOr(c.outline)}
					onChange={(outline) => set({ outline })}
				/>
				<Toggle
					label="Shadow"
					checked={c.shadow}
					onChange={(shadow) => set({ shadow })}
				/>
				<Row label="Words at a time">
					<Segmented
						label="Words at a time"
						value={String(c.per) as (typeof WORD_COUNTS)[number]}
						items={WORD_COUNTS.map((count) => ({ value: count, label: count }))}
						onChange={(per) => set({ per: Number(per) })}
					/>
				</Row>
				<Toggle
					label="Capital letters"
					checked={c.upper}
					onChange={(upper) => set({ upper })}
				/>
				<Place value={c.y} onAuto={() => set({ y: null })} />
			</Section>
		</>
	);
};

const HeadingControls = ({ look, onChange }: Props) => {
	const h = look.hook;
	const outline = h.outline ?? (h.bg ? 0 : 6);
	const set = (patch: Partial<Heading>) =>
		onChange({ ...look, hook: { ...h, ...patch } });
	const showToggle = (
		<Toggle
			label="Show the heading"
			checked={h.show}
			onChange={(show) => set({ show })}
		/>
	);
	if (!h.show) return <Section>{showToggle}</Section>;
	return (
		<>
			<Section>{showToggle}</Section>
			<Section title="Presets">
				<PresetGrid>
					{HOOK_PRESETS.map(([name, preset]) => (
						<Tile
							key={name}
							label={name}
							selected={same({ ...h, outline }, preset)}
							onClick={() => set(preset)}
						>
							<HeadingSample preset={preset} />
						</Tile>
					))}
				</PresetGrid>
			</Section>
			<Section title="Font">
				<Fonts value={h.font} onChange={(font) => set({ font })} />
			</Section>
			<Section title="Colours">
				<Swatches label="Text" value={h.color} onChange={(color) => set({ color })} />
				<Toggle
					label="Box behind the heading"
					checked={h.bg}
					onChange={(bg) => set({ bg })}
				/>
				{h.bg && (
					<Swatches label="Box colour" value={h.bgc} onChange={(bgc) => set({ bgc })} />
				)}
				<Slider
					label="Outline"
					value={outline}
					min={0}
					max={14}
					text={noneOr(outline)}
					onChange={(next) => set({ outline: next })}
				/>
			</Section>
			<Section title="Size and letters">
				<Slider
					label="Size"
					value={h.size || 96}
					min={60}
					max={160}
					text={sizeText(h.size || 96, 85, 115)}
					onChange={(size) => set({ size })}
				/>
				<Toggle
					label="Capital letters"
					checked={Boolean(h.upper)}
					onChange={(upper) => set({ upper })}
				/>
			</Section>
			<Section title="Place">
				<Place value={h.y} onAuto={() => set({ y: null })} />
			</Section>
		</>
	);
};

const LayoutControls = ({ look, onChange }: Props) => {
	const catalog = useTemplateCatalog().data;
	const cam = look.cam;
	const camStyle = look.cam_style ?? { r: 0, bw: 0, bc: "FFFFFF" };
	const podcast = look.layout === "podcast";
	const set = (patch: Partial<Look>) => onChange({ ...look, ...patch });
	const setCamStyle = (patch: Partial<Look["cam_style"]>) =>
		set({ cam_style: { ...camStyle, ...patch } });
	const handleLayout = (layout: string) =>
		set({ layout, cam: layout === "podcast" ? null : look.cam });
	const camButton = (key: keyof typeof CAM_AT, label: string) => (
		<Button
			size="sm"
			variant={cam && same(cam, CAM_AT[key]) ? "primary" : "default"}
			onClick={() => set({ cam: CAM_AT[key] })}
		>
			{label}
		</Button>
	);
	const tileLook = (patch: Partial<Look>): Look => ({
		...look,
		...patch,
		hook: { ...look.hook, show: false },
	});
	return (
		<>
			<Section title="Presets">
				<PresetGrid>
					{LAYOUT_PRESETS.map(([name, preset]) => (
						<Tile
							key={name}
							label={name}
							selected={same(look, preset)}
							onClick={() => set(structuredClone(preset))}
						>
							<StylePreview still look={tileLook(preset)} className="rounded-lg" />
						</Tile>
					))}
				</PresetGrid>
			</Section>
			<Section title="Video">
				<PresetGrid>
					{Object.entries(catalog?.layouts ?? {}).map(([key, name]) => (
						<Tile
							key={key}
							label={name}
							selected={look.layout === key}
							onClick={() => handleLayout(key)}
						>
							<StylePreview
								still
								look={tileLook({
									layout: key,
									cam: key === "podcast" ? null : look.cam,
									cap: { ...look.cap, y: null },
								})}
								className="rounded-lg"
							/>
						</Tile>
					))}
				</PresetGrid>
				{cam && tplGeo(look).stack && (
					<p className="text-xs text-dim">
						The cam fills the full width, so the game fills the rest of the screen.
					</p>
				)}
				{podcast && (
					<p className="text-xs text-dim">
						For podcasts: two people on screen are shown one above the other, one person
						fills the screen. It switches by itself with the camera.
					</p>
				)}
			</Section>
			{!podcast && (
				<Section title="Streamer cam">
					{cam ? (
						<>
							<p className="text-xs text-dim">
								Your streamer's camera goes in this box. Drag it on the preview to move
								it, pull its corner to resize it.
							</p>
							<div className="flex flex-wrap items-center gap-2">
								{camButton("top", "Top half")}
								{camButton("bottom", "Bottom half")}
								{camButton("corner", "Corner")}
								<span className="grow" />
								<Button
									size="sm"
									variant="ghost"
									icon="trash"
									onClick={() => set({ cam: null })}
								>
									Remove
								</Button>
							</div>
							<Slider
								label="Rounded corners"
								value={camStyle.r}
								min={0}
								max={50}
								text={camStyle.r >= 50 ? "Round" : noneOr(camStyle.r, "%")}
								onChange={(r) => setCamStyle({ r })}
							/>
							<Slider
								label="Border"
								value={camStyle.bw}
								min={0}
								max={24}
								text={noneOr(camStyle.bw, " px")}
								onChange={(bw) => setCamStyle({ bw })}
							/>
							{camStyle.bw > 0 && (
								<Swatches
									label="Border colour"
									value={camStyle.bc}
									onChange={(bc) => setCamStyle({ bc })}
								/>
							)}
							<Row label="Where's the cam in the stream?">
								<Segmented
									label="Where's the cam in the stream?"
									value={look.cam_src ? "draw" : "ai"}
									items={[
										{ value: "ai", label: "AI picks it" },
										{ value: "draw", label: "Draw it" },
									]}
									onChange={(mode) =>
										set({
											cam_src:
												mode === "draw"
													? (catalog?.sample_cam ?? { x: 0.7, y: 0.05, w: 0.25, h: 0.3 })
													: null,
										})
									}
								/>
							</Row>
							{look.cam_src ? (
								<SourcePicker
									kind="cam"
									box={look.cam_src}
									look={look}
									label="Cam"
									onChange={(cam_src) => set({ cam_src })}
								/>
							) : (
								<p className="text-xs text-dim">
									Cutsy finds the camera in each stream by itself.
								</p>
							)}
						</>
					) : (
						<>
							<p className="text-xs text-dim">
								Put the streamer's camera in the clip. Cutsy finds it in their stream by
								itself.
							</p>
							<div>
								<Button icon="plus" onClick={() => set({ cam: CAM_AT.top })}>
									Add streamer cam
								</Button>
							</div>
						</>
					)}
				</Section>
			)}
			<Section title="Part of the video">
				<p className="text-xs text-dim">
					Zoomed-in stream, or only one part matters? Draw the part to show.
				</p>
				<div>
					<Segmented
						label="Part of the video"
						value={look.game_src ? "part" : "all"}
						items={[
							{ value: "all", label: "All of it" },
							{ value: "part", label: "Pick a part" },
						]}
						onChange={(mode) =>
							set({
								game_src: mode === "part" ? { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } : null,
							})
						}
					/>
				</div>
				{look.game_src && (
					<SourcePicker
						kind="game"
						box={look.game_src}
						look={look}
						label="Video"
						onChange={(game_src) => set({ game_src })}
					/>
				)}
			</Section>
		</>
	);
};

export const LookEditor = ({
	tab,
	onTab,
	look,
	onChange,
}: Props & { tab: EditorTab; onTab: (tab: EditorTab) => void }) => (
	<div className="grid min-w-0 content-start gap-4">
		<Segmented
			label="Style part"
			value={tab}
			onChange={onTab}
			className="self-start"
			items={[
				{ value: "captions", label: "Captions" },
				{ value: "heading", label: "Heading" },
				{ value: "layout", label: "Layout" },
			]}
		/>
		<div className="rounded-2xl border border-line bg-panel/60 p-4">
			{tab === "captions" ? (
				<CaptionControls look={look} onChange={onChange} />
			) : tab === "heading" ? (
				<HeadingControls look={look} onChange={onChange} />
			) : (
				<LayoutControls look={look} onChange={onChange} />
			)}
		</div>
	</div>
);

export const focusOf = (tab: EditorTab) =>
	tab === "captions" ? "cap" : tab === "heading" ? "hook" : "video";
