import { useState, type ReactNode } from "react";
import type { Snapshot } from "../../shared/model";
import { act, navigate, setShell, tryAct } from "../lib/store";
import { NewStreamerForm } from "../app/NewStreamer";
import { Button, Icon, type IconName } from "../ui/kit";
import { AIForm } from "./AI";
import { Tools } from "./Settings";
import { startTour } from "./WhatsNew";
import { cn } from "cn";

const STEPS = [
	{ id: "welcome", label: "Welcome", hint: "What Cutsy does" },
	{ id: "tools", label: "Video tools", hint: "Downloader, encoder and speech" },
	{ id: "ai", label: "AI", hint: "A provider key or a local model" },
	{ id: "streamer", label: "Streamer", hint: "Optional" },
	{ id: "done", label: "Ready", hint: "Start clipping" },
] as const;
type Step = (typeof STEPS)[number]["id"];

const FEATURES: { icon: IconName; title: string; text: string }[] = [
	{ icon: "film", title: "Any VOD or live stream", text: "YouTube, Twitch and Kick" },
	{ icon: "bolt", title: "AI picks the moments", text: "And writes a hook for each" },
	{ icon: "scissors", title: "Captioned and vertical", text: "Rendered on this device" },
];

/* Closes setup and remembers it, so it only opens by itself on first launch. */
const finish = async () => {
	setShell({ setup: false });
	await tryAct({ type: "saveSettings", settings: { setupDone: true } });
};

const Logo = ({ className }: { className: string }) => (
	<svg viewBox="100 100 824 824" aria-hidden className={cn("text-fg", className)}>
		<rect x="100" y="100" width="824" height="824" rx="185" className="fill-strong" />
		<path
			fill="currentColor"
			d="M566 251.4 L479.53 269.73 A262 262 0 0 0 534 788 H782 V670 H534 A144 144 0 0 1 504.06 385.15 Z M622.34 239.37 L710.37 220.66 648.83 354.38 560.8 373.09 Z M767.1 208.6 L791.63 324.02 705.57 342.31 Z"
		/>
	</svg>
);

const Heading = ({ title, children }: { title: string; children: ReactNode }) => (
	<header className="grid gap-2">
		<h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
		<p className="max-w-xl text-dim">{children}</p>
	</header>
);

/* The left rail: every step with where the user is. Hidden on narrow windows, where the eyebrow above each heading takes over. */
const Rail = ({ step }: { step: Step }) => {
	const at = STEPS.findIndex(({ id }) => id === step);
	return (
		<aside className="hidden w-72 flex-none flex-col border-r border-line bg-panel/60 px-6 pt-14 pb-6 md:flex">
			<div className="flex items-center gap-2.5">
				<Logo className="size-8" />
				<span className="text-[15px] font-semibold tracking-tight">Cutsy setup</span>
			</div>
			<ol aria-label="Setup steps" className="mt-10 grid">
				{STEPS.map(({ id, label, hint }, index) => {
					const current = index === at;
					const done = index < at;
					return (
						<li
							key={id}
							aria-current={current ? "step" : undefined}
							className="relative flex gap-3 pb-6 last:pb-0"
						>
							{index < STEPS.length - 1 && (
								<span
									aria-hidden
									className={cn(
										"absolute top-7 bottom-1 left-[13px] w-px",
										done ? "bg-fg/40" : "bg-line",
									)}
								/>
							)}
							<span
								className={cn(
									"relative grid size-7 flex-none place-items-center rounded-full text-xs font-semibold transition-colors",
									current
										? "bg-fg text-ink"
										: done
											? "bg-strong text-text"
											: "border border-line text-dim",
								)}
							>
								{done ? <Icon name="check" className="size-3.5" /> : index + 1}
							</span>
							<span className="grid gap-0.5 pt-1">
								<span
									className={cn(
										"text-sm font-medium",
										current || done ? "text-text" : "text-dim",
									)}
								>
									{label}
								</span>
								<span className="text-xs text-faint">{hint}</span>
							</span>
						</li>
					);
				})}
			</ol>
			<p className="mt-auto text-xs text-faint">
				You can run setup again anytime from Settings → App.
			</p>
		</aside>
	);
};

/* Full-screen first-run setup: tools and speech, AI service, first streamer, then an offer to take the tour. */
export const Setup = ({ data }: { data: Snapshot }) => {
	const [step, setStep] = useState<Step>("welcome");
	const index = STEPS.findIndex(({ id }) => id === step);
	const handleNext = () => setStep(STEPS[index + 1]?.id ?? "done");
	const handleBack = () => setStep(STEPS[index - 1]?.id ?? "welcome");
	const toolsReady = Object.entries(data.tools).every(
		([id, ready]) => ready || id === "speech-ar",
	);
	const handleTour = async () => {
		await finish();
		startTour();
	};
	const handleStart = async () => {
		await finish();
		navigate({ view: "home" });
	};
	const isMiddle = step !== "welcome" && step !== "done";
	return (
		<section aria-label="Set up Cutsy" className="flex min-w-0 flex-1">
			<Rail step={step} />
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex flex-1 overflow-y-auto px-6 pt-14 pb-10 md:px-12">
					<div
						key={step}
						className="m-auto grid w-full max-w-2xl animate-rise content-center gap-8"
					>
						{isMiddle && (
							<p className="-mb-5 text-xs font-medium tracking-wide text-faint uppercase">
								Step {index} of {STEPS.length - 2}
							</p>
						)}
						{step === "welcome" && (
							<>
								<Logo className="size-20" />
								<Heading title="Welcome to Cutsy">
									Turn long videos and live streams into captioned vertical clips, right
									on this device. Setup takes a couple of minutes.
								</Heading>
								<ul className="grid gap-3 sm:grid-cols-3">
									{FEATURES.map(({ icon, title, text }) => (
										<li
											key={title}
											className="grid gap-3 rounded-2xl border border-line bg-muted/50 p-4"
										>
											<span className="grid size-9 place-items-center rounded-xl bg-strong">
												<Icon name={icon} className="size-4" />
											</span>
											<span className="grid gap-0.5">
												<span className="text-sm font-medium">{title}</span>
												<span className="text-xs text-dim">{text}</span>
											</span>
										</li>
									))}
								</ul>
							</>
						)}
						{step === "tools" && (
							<>
								<Heading title="Install the video tools">
									Cutsy downloads, transcribes and renders videos locally with these
									tools.
								</Heading>
								<div className="grid gap-6 rounded-2xl border border-line p-5">
									<Tools data={data} speech={false} />
									<Tools data={data} speech />
								</div>
							</>
						)}
						{step === "ai" && (
							<>
								<Heading title="Connect your AI">
									The AI picks the best moments and writes hooks. Use a provider key or a
									local model with Ollama or LM Studio.
								</Heading>
								<AIForm ai={data.ai} act={act} />
							</>
						)}
						{step === "streamer" && (
							<>
								<Heading title="Add a streamer">
									Keep a streamer's channels, settings and clips together. You can add
									more later from the sidebar.
								</Heading>
								<div className="rounded-2xl border border-line p-5">
									<NewStreamerForm
										inline
										cancelLabel="Skip"
										onCancel={handleNext}
										onCreated={handleNext}
									/>
								</div>
							</>
						)}
						{step === "done" && (
							<>
								<span className="grid size-20 place-items-center rounded-3xl bg-strong">
									<Icon name="check" className="size-9" />
								</span>
								<Heading title="You're ready to clip">
									Add a video on Home and press Make clips. Want a quick look around
									first?
								</Heading>
							</>
						)}
					</div>
				</div>
				<footer className="flex flex-none items-center gap-2 border-t border-line px-6 py-4 md:px-12">
					{isMiddle && <Button onClick={handleBack}>Back</Button>}
					<div className="ml-auto flex items-center gap-2">
						{step === "done" ? (
							<>
								<Button onClick={handleStart}>Start clipping</Button>
								<Button variant="primary" icon="play" onClick={handleTour}>
									Take the tour
								</Button>
							</>
						) : (
							<>
								<Button variant="ghost" onClick={finish}>
									Skip setup
								</Button>
								{step !== "streamer" && (
									<Button variant="primary" onClick={handleNext}>
										{step === "welcome"
											? "Get started"
											: step === "tools" && !toolsReady
												? "Skip for now"
												: "Continue"}
									</Button>
								)}
							</>
						)}
					</div>
				</footer>
			</div>
		</section>
	);
};

export default Setup;
