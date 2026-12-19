import { useState } from "react";
import { cx } from "../lib/cx";

export type Bar = { key: string; label: string; value: number; detail: string };

const WIDTH = 720;
const HEIGHT = 220;
const PAD_LEFT = 32;
const PAD_BOTTOM = 26;
const PAD_TOP = 10;

// A bar with 4px rounded top corners, square on the baseline.
const barPath = (x: number, y: number, width: number, height: number) => {
	if (height <= 0) return "";
	const r = Math.min(4, width / 2, height);
	return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
};

/* Single-series bar chart: no legend (the card title names it), hover tooltip per bar,
   recessive grid, monochrome marks that follow the theme ink. */
export const BarChart = ({
	bars,
	label,
	emptyText,
	className,
}: {
	bars: Bar[];
	label: string;
	emptyText: string;
	className?: string;
}) => {
	const [active, setActive] = useState<number | null>(null);
	const chartHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;
	const peak = Math.max(1, ...bars.map((bar) => bar.value));
	const step = Math.max(1, Math.ceil(peak / 4));
	const top = step * 4;
	const column = (WIDTH - PAD_LEFT) / Math.max(1, bars.length);
	const barWidth = Math.min(18, column - 8);
	const yFor = (value: number) => PAD_TOP + chartHeight * (1 - value / top);
	const empty = bars.every((bar) => !bar.value);
	const current = active === null ? null : bars[active];
	return (
		<div className={cx("relative", className)}>
			{/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- clears hover tooltip when pointer exits chart */}
			<svg
				viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
				role="img"
				aria-label={label}
				className="block h-auto w-full overflow-visible text-[11px]"
				onMouseLeave={() => setActive(null)}
			>
				{[0, 1, 2, 3, 4].map((tick) => (
					<g key={tick}>
						<line
							x1={PAD_LEFT}
							x2={WIDTH}
							y1={yFor(tick * step)}
							y2={yFor(tick * step)}
							className="stroke-line"
							strokeWidth={1}
						/>
						<text
							x={PAD_LEFT - 8}
							y={yFor(tick * step) + 4}
							textAnchor="end"
							className="fill-faint"
						>
							{tick * step}
						</text>
					</g>
				))}
				{bars.map((bar, index) => {
					const cx_ = PAD_LEFT + index * column + column / 2;
					const height = (chartHeight * bar.value) / top;
					const showLabel = index % 2 === (bars.length - 1) % 2;
					return (
						<g key={bar.key}>
							<path
								d={barPath(cx_ - barWidth / 2, yFor(bar.value), barWidth, height)}
								className={cx("fill-fg transition-opacity", {
									"opacity-45": active !== null && active !== index,
								})}
							/>
							{showLabel && (
								<text x={cx_} y={HEIGHT - 6} textAnchor="middle" className="fill-faint">
									{bar.label}
								</text>
							)}
							<rect
								x={PAD_LEFT + index * column}
								y={PAD_TOP}
								width={column}
								height={chartHeight}
								fill="transparent"
								onMouseEnter={() => setActive(index)}
							>
								<title>{bar.detail}</title>
							</rect>
						</g>
					);
				})}
				{empty && (
					<text
						x={(WIDTH + PAD_LEFT) / 2}
						y={PAD_TOP + chartHeight / 2}
						textAnchor="middle"
						className="fill-dim text-[13px]"
					>
						{emptyText}
					</text>
				)}
			</svg>
			{current && active !== null && (
				<div
					role="tooltip"
					className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg backdrop-blur-xl"
					style={{
						left: `${((PAD_LEFT + active * column + column / 2) / WIDTH) * 100}%`,
					}}
				>
					{current.detail}
				</div>
			)}
		</div>
	);
};
