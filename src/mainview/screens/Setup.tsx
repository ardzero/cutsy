import { useState, type ReactNode } from "react";
import type { Snapshot } from "../../shared/model";
import { act, navigate, setShell, tryAct } from "../lib/store";
import { NewStreamerForm } from "../app/NewStreamer";
import { Button, Icon } from "../ui/kit";
import { AIForm } from "./AI";
import { Tools } from "./Settings";
import { startTour } from "./WhatsNew";
import { cn } from "cn";

const STEPS = [
	["tools", "Tools"],
	["ai", "AI"],
	["streamer", "Streamer"],
] as const;
type Step = "welcome" | (typeof STEPS)[number][0] | "done";
const ORDER: Step[] = ["welcome", ...STEPS.map(([id]) => id), "done"];

/* Closes setup and remembers it, so it only opens by itself on first launch. */
const finish = async () => {
	setShell({ setup: false });
	await tryAct({ type: "saveSettings", settings: { setupDone: true } });
};

const Logo = () => (
	<svg viewBox="100 100 824 824" aria-hidden className="size-16 text-fg">
		<rect x="100" y="100" width="824" height="824" rx="185" className="fill-strong" />
		<path
			fill="currentColor"
			d="M566 251.4 L479.53 269.73 A262 262 0 0 0 534 788 H782 V670 H534 A144 144 0 0 1 504.06 385.15 Z M622.34 239.37 L710.37 220.66 648.83 354.38 560.8 373.09 Z M767.1 208.6 L791.63 324.02 705.57 342.31 Z"
		/>
	</svg>
);

const Heading = ({ title, children }: { title: string; children: ReactNode }) => (
	<header className="grid gap-1.5">
		<h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
		<p className="text-dim">{children}</p>
	</header>
);

const Progress = ({ step }: { step: Step }) => {
	const at = ORDER.indexOf(step);
	return (
		<ol aria-label="Setup steps" className="flex items-center gap-2">
			{STEPS.map(([id, label], index) => {
				const position = ORDER.indexOf(id);
				const done = at > position;
				return (
					<li
						key={id}
						aria-current={step === id ? "step" : undefined}
						className={cn(
							"flex items-center gap-2 text-sm",
							step === id ? "text-text" : "text-dim",
						)}
					>
						{index > 0 && <span aria-hidden className="h-px w-6 bg-line" />}
						<span
							className={cn(
								"grid size-6 place-items-center rounded-full text-xs font-semibold",
								step === id
									? "bg-fg text-ink"
									: done
										? "bg-strong"
										: "border border-line",
							)}
						>
							{done ? <Icon name="check" className="size-3" /> : index + 1}
						</span>
						{label}
					</li>
				);
			})}
		</ol>
	);
};

/* Full-screen first-run setup: tools and speech, AI service, first streamer, then an offer to take the tour. */
export const Setup = ({ data }: { data: Snapshot }) => {
	const [step, setStep] = useState<Step>("welcome");
	const index = ORDER.indexOf(step);
	const handleNext = () => setStep(ORDER[index + 1] ?? "done");
	const handleBack = () => setStep(ORDER[index - 1] ?? "welcome");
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
	return (
		<section aria-label="Set up Cutsy" className="flex min-w-0 flex-1 flex-col">
			<div className="mt-11 flex h-10 flex-none items-center justify-end px-4">
				{step !== "done" && (
					<Button size="sm" variant="ghost" onClick={finish}>
						Skip setup
					</Button>
				)}
			</div>
			<div className="flex-1 overflow-y-auto px-6 pb-10">
				<div className="mx-auto grid w-full max-w-3xl gap-6 pt-6">
					{step !== "welcome" && step !== "done" && <Progress step={step} />}
					{step === "welcome" && (
						<div className="grid justify-items-start gap-6 pt-10">
							<Logo />
							<Heading title="Welcome to Cutsy">
								Turn long videos and live streams into captioned vertical clips, right on
								this device. Setup takes a couple of minutes.
							</Heading>
							<ul className="grid gap-3">
								{(
									[
										["down", "Install the video tools and a speech model"],
										["bolt", "Connect an AI service or a local model"],
										["user", "Add a streamer you clip (optional)"],
									] as const
								).map(([icon, text]) => (
									<li key={text} className="flex items-center gap-3">
										<span className="grid size-9 place-items-center rounded-xl bg-strong">
											<Icon name={icon} className="size-4" />
										</span>
										{text}
									</li>
								))}
							</ul>
							<Button variant="primary" onClick={handleNext}>
								Get started
							</Button>
						</div>
					)}
					{step === "tools" && (
						<>
							<Heading title="Install the video tools">
								Cutsy downloads, transcribes and renders videos locally with these tools.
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
								Keep a streamer's channels, settings and clips together. You can add more
								later from the sidebar.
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
						<div className="grid justify-items-start gap-6 pt-10">
							<span className="grid size-16 place-items-center rounded-2xl bg-strong">
								<Icon name="check" className="size-7" />
							</span>
							<Heading title="You're ready to clip">
								Add a video on Home and press Make clips. Want a quick look around first?
							</Heading>
							<div className="flex flex-wrap gap-2">
								<Button variant="primary" icon="play" onClick={handleTour}>
									Take the tour
								</Button>
								<Button onClick={handleStart}>Start clipping</Button>
							</div>
							<p className="text-sm text-dim">
								You can run setup again anytime from Settings → App.
							</p>
						</div>
					)}
					{step !== "welcome" && step !== "done" && (
						<footer className="flex items-center gap-2 border-t border-line pt-4">
							<Button onClick={handleBack}>Back</Button>
							{step !== "streamer" && (
								<Button className="ml-auto" variant="primary" onClick={handleNext}>
									{step === "tools" && !toolsReady ? "Skip for now" : "Continue"}
								</Button>
							)}
						</footer>
					)}
				</div>
			</div>
		</section>
	);
};

export default Setup;
