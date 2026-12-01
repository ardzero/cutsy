/// <reference types="vite/client" />
import { useCallback, useState, useSyncExternalStore } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { api } from "../lib/api";
import { Button } from "./controls";
import type { Box, Look } from "../../shared/templates";
import { handleBoxDrag } from "../lib/style-box-drag";
import { tplGeo, TPL_WORDS } from "../lib/style-geometry";
import { FONTS } from "../../shared/templates";
const fontFiles = import.meta.glob("../../../assets/fonts/*.ttf", {
	query: "?url",
	import: "default",
	eager: true,
}) as Record<string, string>;
const fontReady = Promise.all(
	Object.entries(FONTS).map(async ([name, file]) => {
		const url = fontFiles[`../../../assets/fonts/${file}`];
		if (!url) return;
		const face = new FontFace(`pcf ${name}`, `url(${url})`);
		document.fonts.add(await face.load());
	}),
);
void fontReady.catch(() => {});

let sample: Promise<string> | undefined;
const loadSample = () =>
	(sample ??= api
		.action({ type: "templateSample" })
		.then(() => api.styleUrl("sample"))
		.catch((cause) => {
			sample = undefined;
			throw cause;
		}));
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
export const StylePreview = ({
	look,
	onChange,
}: {
	look: Look;
	onChange?: (look: Look) => void;
}) => {
	const handleDrag = (event: PointerEvent<HTMLElement>, part: "cap" | "hook") => {
		if (!onChange) return;
		event.preventDefault();
		const node = event.currentTarget;
		const frame = node.parentElement!.getBoundingClientRect();
		node.setPointerCapture(event.pointerId);
		let y = look[part].y;
		const move = (pointer: globalThis.PointerEvent) => {
			let next = Math.max(
				5,
				Math.min(95, ((pointer.clientY - frame.top) / frame.height) * 100),
			);
			const snap = [15, 50, 80].find((value) => Math.abs(value - next) < 2.2);
			if (snap !== undefined) next = snap;
			y = Math.round(next * 10) / 10;
			node.style.top = `${y}%`;
		};
		const finish = () => {
			node.removeEventListener("pointermove", move);
			node.removeEventListener("pointerup", finish);
			node.removeEventListener("pointercancel", finish);
			onChange({ ...look, [part]: { ...look[part], y } });
		};
		node.addEventListener("pointermove", move);
		node.addEventListener("pointerup", finish);
		node.addEventListener("pointercancel", finish);
	};
	const [url, setUrl] = useState("");
	const [blur, setBlur] = useState("");
	const [picture, setPicture] = useState("");
	const [fontMetrics, setFontMetrics] = useState<{
		em: Record<string, number>;
		hk: Record<string, number>;
	}>({ em: {}, hk: {} });
	const [error, setError] = useState("");
	const [visible, setVisible] = useState(false);
	const time = useSyncExternalStore(visible ? subscribe : () => () => {}, () => clock);
	const handleMount = useCallback((node: HTMLDivElement | null) => {
		if (!node) return;
		let alive = true;
		void api.templateCatalog().then((value) => {
			if (alive) setFontMetrics(value);
		});
		void api.styleUrl("picture").then((value) => {
			if (alive) setPicture(value);
		});
		void api.styleUrl("blur").then((value) => {
			if (alive) setBlur(value);
		});
		void loadSample()
			.then((value) => {
				if (alive) setUrl(value);
			})
			.catch((cause) => {
				if (alive) setError(String(cause));
			});
		const observer = new IntersectionObserver(
			(entries) => {
				setVisible(entries[0]?.isIntersecting ?? false);
			},
			{ rootMargin: "120px" },
		);
		observer.observe(node);
		return () => {
			alive = false;
			observer.disconnect();
		};
	}, []);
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
	const em = c.size * (fontMetrics.em[c.font] || 0.72);
	const words = TPL_WORDS.slice(
		(group % Math.max(1, Math.floor(TPL_WORDS.length / n))) * n,
		(group % Math.max(1, Math.floor(TPL_WORDS.length / n))) * n + n,
	);
	const video = (box: Box | null, position = "50% 50%") => (
		<video
			ref={(node) => {
				if (!node) return;
				if (visible) {
					const wanted = time % (node.duration || 10);
					if (Math.abs(node.currentTime - wanted) > 0.25) node.currentTime = wanted;
					void node.play().catch(() => {});
				} else node.pause();
			}}
			src={visible ? url : undefined}
			poster={picture}
			muted
			loop
			playsInline
			aria-label="Style sample video"
			className="block h-full w-full object-cover"
			style={{ ...cropStyle(box), objectPosition: position }}
		/>
	);
	return (
		<div
			ref={handleMount}
			className="relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-[inherit] bg-black [container-type:inline-size] select-none"
		>
			{look.layout !== "crop" && (
				<div
					className="absolute inset-0 bg-cover bg-center"
					style={{
						backgroundImage: url ? `url('${blur}')` : undefined,
					}}
				/>
			)}
			{look.layout === "podcast" ? (
				<>
					<div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden border-b border-black">
						{video(look.game_src, "22% 30%")}
					</div>
					<div className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden border-t border-black">
						{video(look.game_src, "78% 30%")}
					</div>
				</>
			) : (
				<div
					className="absolute inset-x-0 overflow-hidden"
					style={{ top: `${g.top / 19.2}%`, height: `${g.h / 19.2}%` }}
				>
					{video(look.game_src)}
				</div>
			)}
			{look.cam && look.layout !== "podcast" && (
				<div
					onPointerDown={(event) => {
						if (onChange && look.cam)
							handleBoxDrag(event, look.cam, (cam) => onChange({ ...look, cam }));
					}}
					className="touch-none absolute z-10 flex flex-col items-center justify-center overflow-hidden border border-dashed border-white/80 bg-white/20 text-white"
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
					{onChange &&
						["nw", "ne", "sw", "se"].map((corner) => (
							<span
								key={corner}
								data-corner={corner}
								className="absolute z-20 size-3 rounded border-2 border-black bg-white"
								style={{
									left: corner.includes("w") ? 0 : undefined,
									right: corner.includes("e") ? 0 : undefined,
									top: corner.includes("n") ? 0 : undefined,
									bottom: corner.includes("s") ? 0 : undefined,
								}}
							/>
						))}
					{look.cam_src ? (
						video(look.cam_src)
					) : (
						<span className="text-[3.6cqw] font-bold">Streamer cam</span>
					)}
				</div>
			)}
			{h.show && (
				<div
					onPointerDown={(event) => handleDrag(event, "hook")}
					className="touch-none absolute left-1/2 min-w-[30cqw] -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-[2.4cqw] px-[3.4cqw] py-[1.8cqw] leading-[1.15] font-extrabold [paint-order:stroke_fill]"
					style={{
						top: `${h.y ?? g.hook / 19.2}%`,
						fontFamily: `'pcf ${h.font}',sans-serif`,
						fontSize: px(
							h.size * (fontMetrics.hk[h.font] || 1) * (fontMetrics.em[h.font] || 0.57),
						),
						color: `#${h.color}`,
						background: h.bg ? `#${h.bgc}` : "none",
						WebkitTextStroke: `${px(h.outline * 2)} black`,
					}}
				>
					{h.upper ? "HE ACTUALLY DID IT 😭" : "he actually did it 😭"}
				</div>
			)}
			{c.show && (
				<div
					onPointerDown={(event) => handleDrag(event, "cap")}
					className="touch-none absolute inset-x-[3%] -translate-y-1/2 text-center leading-[1.1] whitespace-nowrap [paint-order:stroke_fill]"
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
			{error && (
				<div className="absolute inset-0 grid place-content-center gap-3 bg-black/90 p-4 text-white">
					<p role="alert">{error}</p>
					{error.includes("Install ffmpeg") && (
						<Button
							onClick={async () => {
								try {
									await api.action({ type: "setupTools" });
									setUrl(await loadSample());
									setError("");
								} catch (cause) {
									setError(String(cause));
								}
							}}
						>
							Install preview tools
						</Button>
					)}
				</div>
			)}
		</div>
	);
};
