import "../lib/fonts";
import { captionFont } from "../lib/fonts";
import { cx } from "../lib/cx";
import type { Look } from "../../shared/templates";

/* A tiny "CLIP THIS" swatch in a style's own caption font and highlight colour. */
export const StyleMini = ({ look, className }: { look?: Look; className?: string }) => {
	const upper = look?.cap.upper ?? true;
	return (
		<span
			aria-hidden="true"
			className={cx(
				"inline-grid size-6 flex-none place-items-center overflow-hidden rounded-md bg-black text-[7px] leading-[1.05] font-bold text-white",
				className,
			)}
			style={{ fontFamily: captionFont(look?.cap.font ?? "Archivo Black") }}
		>
			<span className="text-center">
				{upper ? "CLIP" : "Clip"}
				<br />
				<b style={{ color: look?.cap.hi ?? "#ffff00" }}>{upper ? "THIS" : "this"}</b>
			</span>
		</span>
	);
};
