import { cn } from "cn";

export const navRow = cn(
	"relative flex h-[31px] w-full flex-none items-center gap-2.5 rounded-lg px-1.5 text-left text-[13px] font-medium transition-colors",
	"in-data-collapsed:justify-center in-data-collapsed:px-0",
);
/* The highlight behind the open page. One element that glides, so it moves between rows. */
export const NavHighlight = ({ index }: { index: number }) => {
	if (index < 0) return null;
	return (
		<span
			aria-hidden="true"
			// Rows are 31px high with a 2px gap.
			style={{ translate: `0 ${index * 33}px` }}
			className="absolute inset-x-1.5 top-2 h-[31px] rounded-lg bg-strong transition-[translate,opacity] duration-400 ease-glide starting:opacity-0"
		/>
	);
};

export const Logo = ({ className }: { className?: string }) => (
	<strong
		className={cn(
			"mr-1.5 flex items-center gap-2 text-sm font-bold tracking-tight",
			className,
		)}
	>
		{/* The mark from icons/stable.svg, without its background. */}
		<svg viewBox="242 208 580 580" aria-hidden="true" className="size-4 fill-current">
			<path d="M566 251.4 L479.53 269.73 A262 262 0 0 0 534 788 H782 V670 H534 A144 144 0 0 1 504.06 385.15 Z M622.34 239.37 L710.37 220.66 648.83 354.38 560.8 373.09 Z M767.1 208.6 L791.63 324.02 705.57 342.31 Z" />
		</svg>
		<span className="in-data-collapsed:hidden">Cutsy</span>
	</strong>
);

export const footButtonBase =
	"relative grid h-8 flex-none place-items-center rounded-lg p-0 opacity-85 hover:opacity-100";
export const footButton = `${footButtonBase} w-8`;
export const FOOT_ICON_SIZE = { settings: "size-5", ai: "size-[22px]" } as const;
