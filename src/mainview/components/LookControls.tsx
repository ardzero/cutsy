import { Tabs, TabsList, TabsTab, TabsPanel } from "@ui-sdk/react/tabs";
import { Button, Choice, TextField } from "./controls";
import { FONTS, ANIMS, LAYOUT_NAMES, type Look, type Box } from "../../shared/templates";

import { CAP_PRESETS, HOOK_PRESETS, LAYOUT_PRESETS } from "../lib/style-presets";
import { StylePreview } from "./StylePreview";

type Props = { look: Look; onChange: (look: Look) => void };
const labels: Record<string, string> = {
	show: "Show",
	anim: "Animation",
	font: "Font",
	color: "Text colour",
	hi: "Word being said",
	key: "Key words",
	outline: "Outline",
	shadow: "Shadow",
	size: "Size",
	per: "Words at a time",
	upper: "Capital letters",
	pop: "Pop scale",
	y: "Place (% down)",
	bg: "Background",
	bgc: "Background colour",
	r: "Corner radius",
	bw: "Border width",
	bc: "Border colour",
};
const bounds: Record<string, [number, number]> = {
	size: [60, 200],
	outline: [0, 14],
	per: [1, 5],
	pop: [100, 120],
	y: [5, 95],
	r: [0, 50],
	bw: [0, 24],
};
export const LookControls = ({ look, onChange }: Props) => {
	const renderPresets = (part: "cap" | "hook" | "layout") => {
		const presets =
			part === "cap" ? CAP_PRESETS : part === "hook" ? HOOK_PRESETS : LAYOUT_PRESETS;
		return (
			<section className="col-span-full space-y-2">
				<h3>Presets</h3>
				<div className="flex gap-2 overflow-x-auto pb-3">
					{presets.map(([name, value]) => {
						const next =
							part === "layout"
								? { ...look, ...value }
								: { ...look, [part]: { ...look[part], ...value } };
						return (
							<Button
								key={name}
								className="w-28 shrink-0 space-y-2 rounded-lg border border-[var(--border)] p-2 text-left"
								onClick={() => onChange(structuredClone(next))}
							>
								<StylePreview look={next} />
								<span>{name}</span>
							</Button>
						);
					})}
				</div>
			</section>
		);
	};
	const handlePart = (part: "cap" | "hook" | "cam_style", key: string, value: unknown) =>
		onChange({ ...look, [part]: { ...look[part], [key]: value } });
	const renderPart = (part: "cap" | "hook" | "cam_style") =>
		Object.entries(look[part]).map(([key, value]) => {
			const label = labels[key] || key;
			const handleChange = (next: unknown) => handlePart(part, key, next);
			if (typeof value === "boolean")
				return (
					<Choice
						key={key}
						label={label}
						value={String(value)}
						items={[
							["true", "On"],
							["false", "Off"],
						]}
						onChange={(v) => handleChange(v === "true")}
					/>
				);
			if (key === "font" || key === "anim")
				return (
					<Choice
						key={key}
						label={label}
						value={String(value)}
						items={Object.entries(key === "font" ? FONTS : ANIMS).map(([k, v]) => [
							k,
							String(key === "font" ? k : v),
						])}
						onChange={handleChange}
					/>
				);
			if (typeof value === "number" || key === "y")
				return (
					<div key={key}>
						<TextField
							label={label}
							type="number"
							value={value === null ? "" : String(value)}
							description={
								key === "y" ? "Leave blank for automatic placement" : undefined
							}
							onChange={(v) => {
								const limits = bounds[key];
								const number = Number(v);
								handleChange(
									v === "" && key === "y"
										? null
										: limits
											? Math.max(
													limits[0],
													Math.min(
														part === "hook" && key === "size" ? 160 : limits[1],
														number,
													),
												)
											: number,
								);
							}}
						/>
					</div>
				);
			return (
				<TextField
					key={key}
					label={label}
					type="color"
					value={`#${value}`}
					onChange={(v) => handleChange(v.replace("#", ""))}
				/>
			);
		});
	const renderBox = (part: "cam" | "cam_src" | "game_src", title: string) => (
		<section className="space-y-3 border-t border-[var(--border)] pt-4">
			<div className="flex items-center justify-between">
				<h3>{title}</h3>
				<Button
					className="btn sm"
					onClick={() =>
						onChange({
							...look,
							[part]: look[part]
								? null
								: part === "cam"
									? { x: 4, y: 4, w: 44, h: 17 }
									: { x: 0, y: 0, w: 1, h: 1 },
						})
					}
				>
					{look[part] ? "Remove" : "Add"}
				</Button>
			</div>
			{look[part] && (
				<div className="grid grid-cols-2 gap-3">
					{(["x", "y", "w", "h"] as const).map((key) => (
						<TextField
							key={key}
							label={`${title} ${key}`}
							type="number"
							value={String(look[part]![key])}
							description={
								part === "cam" ? "Percent of output" : "Fraction of source (0 to 1)"
							}
							onChange={(v) =>
								onChange({
									...look,
									[part]: { ...(look[part] as Box), [key]: Number(v) },
								})
							}
						/>
					))}
				</div>
			)}
		</section>
	);
	return (
		<Tabs defaultValue="cap" className="min-w-0">
			<TabsList aria-label="Style controls" className="mb-5 flex gap-2">
				{[
					["cap", "Captions"],
					["hook", "Heading"],
					["layout", "Layout"],
				].map(([value, label]) => (
					<TabsTab
						className="btn flex-1 data-selected:bg-white/15"
						key={value}
						value={value}
					>
						{label}
					</TabsTab>
				))}
			</TabsList>
			<TabsPanel value="cap" className="grid grid-cols-2 gap-4">
				{renderPresets("cap")}
				{renderPart("cap")}
			</TabsPanel>
			<TabsPanel value="hook" className="grid grid-cols-2 gap-4">
				{renderPresets("hook")}
				{renderPart("hook")}
			</TabsPanel>
			<TabsPanel value="layout" className="space-y-5">
				{renderPresets("layout")}
				<Choice
					label="Layout"
					value={look.layout}
					items={Object.entries(LAYOUT_NAMES)}
					onChange={(layout) =>
						onChange({ ...look, layout, cam: layout === "podcast" ? null : look.cam })
					}
				/>
				{renderBox("cam", "Streamer cam")}
				{renderBox("cam_src", "Camera source")}
				{renderBox("game_src", "Game source")}
				<div className="grid grid-cols-2 gap-4">{renderPart("cam_style")}</div>
			</TabsPanel>
		</Tabs>
	);
};
