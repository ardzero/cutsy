import { Icon } from "../../ui/kit";
import { formatLength } from "../../app/format";
export const JobHeading = ({
	title,
	thumb,
	duration,
	meta,
	url,
}: {
	title: string;
	thumb?: string | null;
	duration: number;
	meta: string;
	url: boolean;
}) => (
	<>
		<span className="relative grid h-[54px] w-24 flex-none place-items-center overflow-hidden rounded-xl bg-strong">
			{thumb ? (
				<img src={thumb} alt="" loading="lazy" className="size-full object-cover" />
			) : (
				<Icon name={url ? "link" : "film"} className="size-5 text-dim" />
			)}
			{duration > 0 && (
				<span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white">
					{formatLength(duration)}
				</span>
			)}
		</span>
		<div className="min-w-0 flex-1">
			<h3 className="truncate text-[15px] font-semibold" title={title}>
				{title}
			</h3>
			<p className="mt-0.5 truncate text-xs text-dim">{meta}</p>
		</div>
	</>
);
