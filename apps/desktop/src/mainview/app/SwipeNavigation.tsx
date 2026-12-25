import { cn } from "cn";
import { canStep, stepPage, type Step } from "../lib/store";
import { Icon } from "../ui/kit";

/* How far, in pixels, the fingers travel before the page changes. */
const TRAVEL = 150;
/* Wheel events have no "fingers lifted" signal. A gap this long, in ms, means a new swipe. */
const PAUSE = 50;

const scrollsSideways = (target: EventTarget | null, step: Step) => {
	let el = target instanceof Element ? target : null;
	for (; el; el = el.parentElement) {
		const room = el.scrollWidth - el.clientWidth;
		if (room <= 0 || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
		if (step === -1 ? el.scrollLeft > 0 : el.scrollLeft < room - 1) return true;
	}
	return false;
};
const isCovered = () => !!document.querySelector('[role="dialog"], [role="alertdialog"]');

/* Two finger swipes, like a browser: right goes back, left goes forward. */
const trackSwipes = (show: (step: Step, progress: number) => void) => {
	let last = 0;
	let x = 0;
	let y = 0;
	let ignored = false;
	let hide: ReturnType<typeof setTimeout> | undefined;
	const handleWheel = (event: WheelEvent) => {
		if (event.timeStamp - last > PAUSE) {
			x = y = 0;
			ignored = event.shiftKey || event.ctrlKey || isCovered();
		}
		last = event.timeStamp;
		if (ignored) return;
		x += event.deltaX;
		y += event.deltaY;
		if (Math.abs(x) + Math.abs(y) < 8) return;
		const step = x < 0 ? -1 : 1;
		if (
			Math.abs(x) < Math.abs(y) * 2 ||
			!canStep(step) ||
			scrollsSideways(event.target, step)
		) {
			ignored = true;
			return show(step, 0);
		}
		const progress = Math.min(1, Math.abs(x) / TRAVEL);
		show(step, progress);
		clearTimeout(hide);
		hide = setTimeout(() => show(step, 0), 180);
		if (progress < 1) return;
		// The rest of this swipe, momentum included, must not change the page again.
		ignored = true;
		stepPage(step);
	};
	window.addEventListener("wheel", handleWheel, { passive: true });
	return () => {
		clearTimeout(hide);
		window.removeEventListener("wheel", handleWheel);
	};
};

const SIDES = [-1, 1] as const;
/* Lives outside the component because a new function each render would restart the
   tracker mid swipe, and one swipe could then change the page twice. */
const attachArrows = (node: HTMLDivElement | null) => {
	if (!node) return;
	return trackSwipes((step, progress) => {
		SIDES.forEach((side, index) => {
			const arrow = node.children[index];
			if (!(arrow instanceof HTMLElement)) return;
			const amount = side === step ? progress : 0;
			arrow.style.opacity = String(amount);
			arrow.style.transform = `translateX(${side * (1 - amount) * 48}px)`;
		});
	});
};

/* Listens for page swipes and shows the arrow that follows one at the panel's edge. */
export const SwipeNavigation = () => (
	<div
		ref={attachArrows}
		aria-hidden="true"
		className="pointer-events-none sticky top-1/2 z-30 h-0 overflow-x-clip"
	>
		{SIDES.map((side) => (
			<div
				key={side}
				className={cn(
					"absolute -top-5 grid size-10 place-items-center rounded-full bg-fg text-ink opacity-0 shadow-lg transition-[opacity,transform] duration-100 ease-out",
					{ "left-4": side === -1, "right-4": side === 1 },
				)}
			>
				<Icon
					name="caret"
					className={cn("size-5", { "rotate-90": side === -1, "-rotate-90": side === 1 })}
				/>
			</div>
		))}
	</div>
);
