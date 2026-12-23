import { version } from "../../shared/version";
import { useState } from "react";
import { navigate, setShell, useShell, type View } from "../lib/store";
import { Button, Card, Icon, Page, type IconName } from "../ui/kit";
import {
	Popover,
	PopoverContent,
	PopoverDescription,
	PopoverTitle,
} from "@ui-sdk/react/popover";

const highlights = [
	[
		"scissors",
		"Clips from long videos",
		"Paste links or add files, set the time range, then trim and caption each highlight.",
		"library",
		"All videos",
	],
	[
		"radio",
		"A workspace for each streamer",
		"Save channels, set recording preferences and keep each streamer’s clips together.",
		"discover",
		"Streamers",
	],
	[
		"money",
		"Campaign rules",
		"Keep logos, hashtags and clip requirements together and apply them to new videos.",
		"campaigns",
		"Campaigns",
	],
	[
		"sliders",
		"Live style previews",
		"Drag captions and headings into place and adjust the camera crop on your own footage.",
		"styles",
		"Styles",
	],
	[
		"bolt",
		"Your choice of AI",
		"Connect a provider or a local model and see how many tokens each task uses.",
		"ai",
		"AI",
	],
] as const satisfies readonly (readonly [IconName, string, string, View, string])[];

export const WhatsNew = () => (
	<Page className="grid gap-4">
		<header className="grid justify-items-start gap-3 py-4">
			<p className="text-xs font-medium tracking-widest text-dim">CUTSY {version}</p>
			<h2 className="text-3xl font-semibold tracking-tight">What's new in Cutsy</h2>
			<Button icon="play" variant="primary" onClick={startTour}>
				Take the tour
			</Button>
		</header>
		{highlights.map(([icon, title, description, view, label]) => (
			<Card key={view} className="flex flex-wrap items-center gap-4 p-5">
				<span className="grid size-11 place-items-center rounded-xl bg-strong">
					<Icon name={icon} className="size-5" />
				</span>
				<div className="min-w-48 flex-1">
					<h3 className="font-semibold">{title}</h3>
					<p className="mt-1 text-sm text-dim">{description}</p>
				</div>
				<Button size="sm" onClick={() => navigate({ view })}>
					{label}
				</Button>
			</Card>
		))}
	</Page>
);

const steps = [
	[
		"play",
		"Welcome to Cutsy",
		"Turn long videos and live streams into captioned vertical clips. Here’s a quick look around.",
		"",
	],
	[
		"link",
		"Start with any video",
		"Paste a YouTube, Twitch or Kick link, or upload a file. Open Options to choose the length and number of clips.",
		'[aria-label="Add videos"]',
	],
	[
		"radio",
		"Streamers",
		"Find a live stream or save a streamer to record their next broadcast.",
		'aside [title="Streamers"]',
	],
	[
		"money",
		"Campaigns",
		"Add a logo, hashtags and rules once and reuse them across clips.",
		'aside [title="Campaigns"]',
	],
	[
		"user",
		"Your streamers",
		"Create a workspace to keep a streamer’s channels, settings and clips together.",
		'aside [title="New streamer"]',
	],
	[
		"film",
		"Every video in one place",
		"Open a clip to trim it, change its captions or download the finished video.",
		'aside [title="All videos"]',
	],
	[
		"bolt",
		"Choose your AI",
		"Connect an AI service or a local model. Open AI to see calls and token usage.",
		'aside [title^="AI:"],aside [title="The AI is not set up"]',
	],
	[
		"bell",
		"Stay up to date",
		"The bell shows finished clips and recordings. Open Settings to manage storage and speech models.",
		'aside [title="Notifications"]',
	],
	["check", "You’re ready to clip", "Add a video on Home and press Make clips.", ""],
] as const;

export const startTour = () => {
	navigate({ view: "home" });
	setShell({ tour: true, palette: false });
};

/* Stands in for an anchor on the steps that point at nothing, so their popover sits mid-window. */
const windowCenter = {
	getBoundingClientRect: () => new DOMRect(innerWidth / 2, innerHeight / 2 - 120, 0, 0),
};

/* Each step is a non-modal popover beside its target, so the part of the app it explains stays visible. */
const TourSteps = () => {
	const [index, setIndex] = useState(0);
	const [icon, title, description, selector] = steps[index]!;
	const last = index === steps.length - 1;
	const handleClose = () => setShell({ tour: false });
	const handleTarget = (ring: HTMLDivElement | null) => {
		if (!ring) return;
		ring.style.display = "none";
		if (!selector) return;
		const target = document.querySelector(selector);
		if (!target) return;
		const position = () => {
			const box = target.getBoundingClientRect();
			Object.assign(ring.style, {
				display: box.width ? "block" : "none",
				top: box.top - 4 + "px",
				left: box.left - 4 + "px",
				width: box.width + 8 + "px",
				height: box.height + 8 + "px",
			});
		};
		position();
		const observer = new ResizeObserver(position);
		observer.observe(target);
		window.addEventListener("resize", position, { passive: true });
		document.addEventListener("scroll", position, { capture: true, passive: true });
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", position);
			document.removeEventListener("scroll", position, true);
		};
	};
	return (
		<>
			<div
				key={index}
				ref={handleTarget}
				aria-hidden
				className="pointer-events-none fixed z-[45] hidden rounded-2xl border-2 border-white shadow-lg"
			/>
			<Popover
				open
				onOpenChange={(open, details) => {
					// Clicking around the app shouldn't end the tour, only Escape or Finish.
					if (!open && details.reason === "escape-key") handleClose();
				}}
			>
				<PopoverContent
					anchor={selector || windowCenter}
					side={selector.startsWith("aside") ? "right" : "bottom"}
					sideOffset={selector ? 14 : 0}
					collisionPadding={12}
					className="z-50 grid w-80 gap-3 rounded-2xl border border-line bg-panel p-4 text-text shadow-2xl backdrop-blur-2xl outline-none"
				>
					<div className="flex items-center gap-3">
						<span className="grid size-9 flex-none place-items-center rounded-xl bg-strong">
							<Icon name={icon} className="size-4.5" />
						</span>
						<PopoverTitle className="text-base font-semibold">{title}</PopoverTitle>
					</div>
					<PopoverDescription aria-live="polite" className="text-sm text-dim">
						{description}
					</PopoverDescription>
					<div className="h-1 overflow-hidden rounded-full bg-strong">
						<div
							className="h-full bg-fg"
							style={{ width: ((index + 1) / steps.length) * 100 + "%" }}
						/>
					</div>
					<div className="flex items-center gap-2">
						<span className="mr-auto text-xs text-dim">
							{index + 1} of {steps.length}
						</span>
						{index > 0 && (
							<Button size="sm" onClick={() => setIndex(index - 1)}>
								Back
							</Button>
						)}
						<Button
							size="sm"
							variant="primary"
							onClick={() => (last ? handleClose() : setIndex(index + 1))}
						>
							{last ? "Finish" : "Next"}
						</Button>
					</div>
				</PopoverContent>
			</Popover>
		</>
	);
};
export const Tour = () => (useShell().tour ? <TourSteps /> : null);
