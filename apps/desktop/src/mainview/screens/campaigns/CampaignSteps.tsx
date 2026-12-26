import { cn } from "cn";
import { Icon } from "../../ui/kit";
type Step = {
	icon: "money" | "check" | "scissors" | "cal";
	title: string;
	text: string;
	got: string;
	done: boolean;
};

export const CampaignSteps = ({
	picked,
	ready,
	made,
}: {
	picked: number;
	ready: boolean;
	made: number;
}) => {
	const steps: Step[] = [
		{
			icon: "money",
			title: "Pick",
			text: "A brand pays you for every 1,000 views your clips get.",
			got: picked ? `${picked} picked` : "",
			done: picked > 0,
		},
		{
			icon: "check",
			title: "Set it up",
			text: "Add its logo and hashtags, then turn it on.",
			got: ready ? "Ready" : "",
			done: ready,
		},
		{
			icon: "scissors",
			title: "Make clips",
			text: "From a live stream or a video. Cutsy picks the best moments.",
			got: made ? `${made} made` : "",
			done: made > 0,
		},
		{
			icon: "cal",
			title: "Post",
			text: "Download the clips and post them to your channels.",
			got: "",
			done: false,
		},
	];
	const next = steps.findIndex((step) => !step.done);
	if (next < 0 || next === steps.length - 1) return null;
	return (
		<ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
			{steps.map((step, index) => (
				<li
					key={step.title}
					title={step.text}
					className={cn("flex items-start gap-3 rounded-2xl border p-3", {
						"border-fg bg-muted": index === next,
						"border-line": index !== next,
						"opacity-60": step.done,
					})}
				>
					<span className="grid size-8 flex-none place-items-center rounded-full bg-strong">
						<Icon name={step.done ? "check" : step.icon} className="size-4" />
					</span>
					<span className="grid gap-0.5">
						<b className="text-[13px] font-semibold">
							{index + 1}. {step.title}
						</b>
						<span className="text-xs text-dim">{step.got || step.text}</span>
					</span>
				</li>
			))}
		</ol>
	);
};
