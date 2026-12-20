/// <reference types="vite/client" />
import { useCallback, useState, useSyncExternalStore } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { api } from "../../lib/api";
import { useLive, invalidateResources } from "../../lib/resource";
import { errorText, toast } from "../../lib/store";
import { cx } from "../../lib/cx";
import { Button } from "../../ui/kit";
import { useTemplateCatalog } from "../../app/templates";
import type { Box, Look } from "../../../shared/templates";
import { handleBoxDrag } from "../../lib/style-box-drag";
import { tplGeo, TPL_WORDS } from "../../lib/style-geometry";
import "../../lib/fonts";

/* The sample every style plays on: ten seconds of one of your videos. */
export const useStyleSample = () =>
	useLive("style-sample", async () => {
		await api.action({ type: "templateSample" });
		const [video, picture, blur] = await Promise.all([
			api.styleUrl("sample"),
			api.styleUrl("picture"),
			api.styleUrl("blur"),
		]);
		const stamp = `&v=${Date.now()}`;
		return { video: video + stamp, picture: picture + stamp, blur: blur + stamp };
	});
export const reloadStyleSample = () => invalidateResources("style-sample");

/* One shared animation clock, running only while a preview is on screen. */
const listeners = new Set<() => void>();
let clock = 0,
	frame = 0;
const tick = (time: number) => {
	clock = time / 1000;
	for (const listener of listeners) listener();
	frame = requestAnimationFrame(tick);
};
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	if (listeners.size === 1) frame = requestAnimationFrame(tick);
	return () => {
		listeners.delete(listener);
		if (!listeners.size) cancelAnimationFrame(frame);
	};
};
const idle = () => () => {};

const cropStyle = (b: Box | null): CSSProperties =>
	b
		? ({
				objectViewBox: `inset(${b.y * 100}% ${(1 - b.x - b.w) * 100}% ${(1 - b.y - b.h) * 100}% ${b.x * 100}%)`,
			} as CSSProperties)
		: {};
const px = (v: number) => `${v / 10.8}cqw`;
const ease = (x: number) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 2;
const lerp = (a: number, b: number, x: number) => a + (b - a) * ease(x);
const mixHex = (a: string, b: string, x: number) =>
	[0, 2, 4]
		.map((i) =>
			Math.round(
				parseInt(a.slice(i, i + 2), 16) +
					(parseInt(b.slice(i, i + 2), 16) - parseInt(a.slice(i, i + 2), 16)) *
						Math.max(0, Math.min(1, x)),
			)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("");
const SNAPS = [15, 50, 80];
const CORNERS = ["nw", "ne", "sw", "se"] as const;

export const BoxCorners = () =>
	CORNERS.map((corner) => (
		<span
			key={corner}
			data-corner={corner}
			className={cx("absolute z-20 size-3 rounded border-2 border-black bg-white", {
				"left-0": corner.includes("w"),
				"right-0": corner.includes("e"),
				"top-0": corner.includes("n"),
				"bottom-0": corner.includes("s"),
				"cursor-nwse-resize": corner === "nw" || corner === "se",
				"cursor-nesw-resize": corner === "ne" || corner === "sw",
			})}
		/>
	));

type Focus = "cap" | "hook" | "video" | null;

export const StylePreview = ({
	look,
	onChange,
	still = false,
	focus = null,
	className,
}: {
	look: Look;
	onChange?: (look: Look) => void;
	/** A picture instead of the moving video, for small tiles. */
	still?: boolean;
	focus?: Focus;
	className?: string;
}) => {
	const sample = useStyleSample();
	const metrics = useTemplateCatalog().data;
	const [visible, setVisible] = useState(false);
	const time = useSyncExternalStore(
		visible && look.cap.show ? subscribe : idle,
		() => clock,
	);
	const handleMount = useCallback((node: HTMLDivElement | null) => {
		if (!node) return;
		const observer = new IntersectionObserver(
			(entries) => setVisible(entries[0]?.isIntersecting ?? false),
			{ rootMargin: "120px" },
		);
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	const handleDrag = (event: PointerEvent<HTMLElement>, part: "cap" | "hook") => {
		if (!onChange) return;
		event.preventDefault();
		const node = event.currentTarget;
		const box = node.parentElement!.getBoundingClientRect();
		node.setPointerCapture(event.pointerId);
		let y = look[part].y;
		const handleMove = (pointer: globalThis.PointerEvent) => {
			let next = Math.max(
				5,
				Math.min(95, ((pointer.clientY - box.top) / box.height) * 100),
			);
			const snap = SNAPS.find((value) => Math.abs(value - next) < 2.2);
			if (snap !== undefined) next = snap;
			y = Math.round(next * 10) / 10;
			node.style.top = `${y}%`;
		};
		const handleUp = () => {
			node.removeEventListener("pointermove", handleMove);
			node.removeEventListener("pointerup", handleUp);
			node.removeEventListener("pointercancel", handleUp);
			onChange({ ...look, [part]: { ...look[part], y } });
		};
		node.addEventListener("pointermove", handleMove);
		node.addEventListener("pointerup", handleUp);
		node.addEventListener("pointercancel", handleUp);
	};
	const em_ = metrics?.em ?? {};
	const hk = metrics?.hk ?? {};
	const urls = sample.data;
	const g = tplGeo(look),
		c = look.cap,
		h = look.hook,
		n = Math.max(1, Math.min(c.per, 5)),
		k = time / 0.34,
		group = Math.floor(k / n),
		within = k - group * n,
		i = Math.floor(within),
		u = (within - i) * 0.34,
		pop = (c.pop || 112) / 100;
	const em = c.size * (em_[c.font] || 0.72);
	const groups = Math.max(1, Math.floor(TPL_WORDS.length / n));
	const words = TPL_WORDS.slice((group % groups) * n, (group % groups) * n + n);
	const camSource = look.cam_src ?? metrics?.sample_cam ?? null;
	const media = (box: Box | null, position = "50% 50%") => {
		if (!urls) return null;
		const fit = { ...cropStyle(box), objectPosition: position };
		return (
			<div className="relative h-full w-full">
				<img
					src={urls.picture}
					alt=""
					className="absolute inset-0 h-full w-full object-cover"
					style={fit}
				/>
				{!still && (
					<video
						ref={(node) => {
							if (!node) return;
							if (!visible) return void node.pause();
							if (node.paused) void node.play().catch(() => {});
						}}
						src={urls.video}
						preload="metadata"
						muted
						loop
						playsInline
						aria-hidden="true"
						onPlaying={(event) => event.currentTarget.classList.remove("opacity-0")}
						className="absolute inset-0 h-full w-full object-cover opacity-0"
						style={fit}
					/>
				)}
			</div>
		);
	};
	const editable = Boolean(onChange);
	return (
		<div
			ref={handleMount}
			className={cx(
				"relative mx-auto aspect-[9/16] w-full overflow-hidden bg-black [container-type:inline-size] select-none",
				className,
			)}
		>
			{look.layout !== "crop" && urls && (
				<div
					className="absolute inset-0 bg-cover bg-center"
					style={{ backgroundImage: `url('${urls.blur}')` }}
				/>
			)}
			{look.layout === "podcast" ? (
				<>
					<div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden border-b border-black">
						{media(look.game_src, "22% 30%")}
					</div>
					<div className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden border-t border-black">
						{media(look.game_src, "78% 30%")}
					</div>
				</>
			) : (
				<div
					className={cx("absolute inset-x-0 overflow-hidden", {
						"outline-2 -outline-offset-2 outline-white/70 outline-dashed":
							focus === "video",
					})}
					style={{ top: `${g.top / 19.2}%`, height: `${g.h / 19.2}%` }}
				>
					{media(look.game_src)}
				</div>
			)}
			{look.cam && look.layout !== "podcast" && (
				<div
					onPointerDown={(event) => {
						if (onChange && look.cam)
							handleBoxDrag(event, look.cam, (cam) => onChange({ ...look, cam }));
					}}
					className={cx(
						"absolute z-10 flex touch-none flex-col items-center justify-center overflow-hidden bg-white/15 text-white",
						{ "cursor-move border border-dashed border-white/80": editable },
					)}
					style={{
						left: `${look.cam.x}%`,
						top: `${look.cam.y}%`,
						width: `${look.cam.w}%`,
						height: `${look.cam.h}%`,
						borderRadius: px(
							(Math.min(look.cam_style.r, 50) / 100) *
								Math.min(look.cam.w * 10.8, look.cam.h * 19.2),
						),
						boxShadow: `inset 0 0 0 ${px(look.cam_style.bw)} #${look.cam_style.bc}`,
					}}
				>
					{editable && <BoxCorners />}
					{camSource && urls ? (
						media(camSource)
					) : (
						<span className="text-[3.6cqw] font-bold">Streamer cam</span>
					)}
				</div>
			)}
			{h.show && (
				<div
					onPointerDown={(event) => handleDrag(event, "hook")}
					className={cx(
						"absolute left-1/2 z-20 min-w-[30cqw] -translate-x-1/2 -translate-y-1/2 touch-none rounded-[2.4cqw] px-[3.4cqw] py-[1.8cqw] text-center leading-[1.15] font-extrabold whitespace-nowrap [paint-order:stroke_fill]",
						{
							"cursor-ns-resize": editable,
							"ring-2 ring-white/70 ring-offset-2 ring-offset-transparent":
								focus === "hook",
						},
					)}
					style={{
						top: `${h.y ?? g.hook / 19.2}%`,
						fontFamily: `'pcf ${h.font}',sans-serif`,
						fontSize: px(h.size * (hk[h.font] || 1) * (em_[h.font] || 0.57)),
						color: `#${h.color}`,
						background: h.bg ? `#${h.bgc}` : "none",
						WebkitTextStroke: `${px(h.outline * 2)} black`,
					}}
				>
					{h.upper ? "HE ACTUALLY DID IT" : "he actually did it"}
				</div>
			)}
			{c.show && (
				<div
					onPointerDown={(event) => handleDrag(event, "cap")}
					className={cx(
						"absolute inset-x-[3%] z-20 -translate-y-1/2 touch-none text-center leading-[1.1] whitespace-nowrap [paint-order:stroke_fill]",
						{
							"cursor-ns-resize": editable,
							"rounded-[1.5cqw] outline-2 outline-offset-[1.5cqw] outline-white/60 outline-dashed":
								focus === "cap",
						},
					)}
					style={{
						top: `${c.y ?? g.cap / 19.2}%`,
						fontFamily: `'pcf ${c.font}',sans-serif`,
						fontSize: px(em),
						WebkitTextStroke: `${px(c.outline * 2)} black`,
						textShadow: c.shadow ? `${px(5)} ${px(5)} 0 #0007` : undefined,
					}}
				>
					<span
						className="inline-block"
						style={{
							background: c.bg ? `#${c.bgc}` : undefined,
							padding: c.bg ? `${px(em * 0.16)} ${px(em * 0.3)}` : undefined,
							borderRadius: px(em * 0.24),
						}}
					>
						{words.map((word, j) => {
							const base = j === n - 1 && n > 2 ? c.key : c.color;
							let color = base,
								scale = 1,
								box = false;
							if (c.anim === "pop") {
								if (j === i) {
									color = c.hi;
									scale =
										u < 0.09
											? lerp(0.94, pop, u / 0.09)
											: u < 0.2
												? lerp(pop, pop - 0.05, (u - 0.09) / 0.11)
												: pop - 0.05;
								} else if (j < i) {
									const v = (within - j - 1) * 0.34;
									scale = v < 0.09 ? lerp(pop - 0.05, 1, v / 0.09) : 1;
								}
							} else if (c.anim === "fill") {
								if (j < i) color = c.hi;
								else if (j === i) color = mixHex(base, c.hi, u / 0.12);
							} else if (c.anim === "box" && j === i) {
								box = true;
								scale = u < 0.08 ? lerp(0.92, 1, u / 0.08) : 1;
							}
							return (
								<span key={j}>
									<span
										className="inline-block origin-center"
										style={{
											color: `#${color}`,
											transform: `scale(${scale})`,
											background: box ? `#${c.hi}` : undefined,
											padding: c.anim === "box" ? `0 ${px(em * 0.16)}` : undefined,
											borderRadius: px(em * 0.14),
										}}
									>
										{c.upper ? word.toUpperCase() : word}
									</span>{" "}
								</span>
							);
						})}
					</span>
				</div>
			)}
			{sample.error && !still && <SampleError error={sample.error} />}
		</div>
	);
};

const SampleError = ({ error }: { error: string }) => {
	const [busy, setBusy] = useState(false);
	const missingTools = /ffmpeg|tool/i.test(error);
	const handleRepair = async () => {
		setBusy(true);
		try {
			await api.action({ type: "setupTools" });
			reloadStyleSample();
		} catch (cause) {
			toast(errorText(cause), "error");
		} finally {
			setBusy(false);
		}
	};
	return (
		<div className="absolute inset-0 z-30 grid place-content-center gap-3 bg-black/80 p-4 text-center text-[12px] text-white">
			<p>
				{missingTools
					? "Previews need Cutsy's video tools."
					: "The preview video can't be made right now."}
			</p>
			{missingTools && (
				<Button
					size="sm"
					variant="primary"
					disabled={busy}
					onClick={() => void handleRepair()}
				>
					{busy ? "Repairing…" : "Repair video tools"}
				</Button>
			)}
		</div>
	);
};
