import type { PointerEvent } from "react";
import type { Box } from "../../shared/templates";
export const handleBoxDrag = (
	event: PointerEvent<HTMLElement>,
	initial: Box,
	done: (box: Box) => void,
	minW = 15,
	minH = 8,
) => {
	event.preventDefault();
	event.stopPropagation();
	const node = event.currentTarget,
		frame = node.parentElement!.getBoundingClientRect(),
		startX = event.clientX,
		startY = event.clientY,
		box = { ...initial };
	const corner =
		(event.target as HTMLElement).closest<HTMLElement>("[data-corner]")?.dataset.corner ||
		"";
	node.setPointerCapture(event.pointerId);
	const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
	const snap = (v: number, lo: number, hi: number) =>
		v < lo + 2.5 ? lo : v > hi - 2.5 ? hi : v;
	const move = (pointer: globalThis.PointerEvent) => {
		const dx = ((pointer.clientX - startX) / frame.width) * 100,
			dy = ((pointer.clientY - startY) / frame.height) * 100;
		if (corner) {
			if (corner.includes("e")) box.w = clamp(initial.w + dx, minW, 100 - initial.x);
			if (corner.includes("s")) box.h = clamp(initial.h + dy, minH, 100 - initial.y);
			if (corner.includes("w")) {
				box.x = clamp(initial.x + dx, 0, initial.x + initial.w - minW);
				box.w = initial.w + initial.x - box.x;
			}
			if (corner.includes("n")) {
				box.y = clamp(initial.y + dy, 0, initial.y + initial.h - minH);
				box.h = initial.h + initial.y - box.y;
			}
			if (box.x < 2.5) {
				box.w += box.x;
				box.x = 0;
			}
			if (box.y < 2.5) {
				box.h += box.y;
				box.y = 0;
			}
			if (box.x + box.w > 97.5) box.w = 100 - box.x;
			if (box.y + box.h > 97.5) box.h = 100 - box.y;
		} else {
			box.x = snap(clamp(initial.x + dx, 0, 100 - initial.w), 0, 100 - initial.w);
			box.y = snap(clamp(initial.y + dy, 0, 100 - initial.h), 0, 100 - initial.h);
		}
		for (const key of ["x", "y", "w", "h"] as const)
			box[key] = Math.round(box[key] * 10) / 10;
		Object.assign(node.style, {
			left: `${box.x}%`,
			top: `${box.y}%`,
			width: `${box.w}%`,
			height: `${box.h}%`,
		});
	};
	const finish = () => {
		node.removeEventListener("pointermove", move);
		node.removeEventListener("pointerup", finish);
		node.removeEventListener("pointercancel", finish);
		done(box);
	};
	node.addEventListener("pointermove", move);
	node.addEventListener("pointerup", finish);
	node.addEventListener("pointercancel", finish);
};
