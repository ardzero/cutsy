import { useState } from "react";
import { Dialog, DialogBackdrop, DialogClose } from "@ui-sdk/react/dialog";
import {
	Collapsible,
	CollapsiblePanel,
	CollapsibleTrigger,
} from "@ui-sdk/react/collapsible";
import { optionsSchema, type Action, type Entity } from "../../shared/model";
import { Button, TextField, Choice } from "./controls";
import { DialogFrame } from "./DialogFrame";
import { Icon } from "./Icon";

export function ImportDialog({
	open,
	onOpenChange,
	act,
	templates,
	creators,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	act: (action: Action) => Promise<unknown>;
	templates: Entity[];
	creators: Entity[];
}) {
	const [url, setUrl] = useState("");
	const [language, setLanguage] = useState("en");
	const [creator, setCreator] = useState("none");
	const [template, setTemplate] = useState("default");
	const [minimum, setMinimum] = useState("15");
	const [maximum, setMaximum] = useState("60");
	const [count, setCount] = useState("6");
	const [error, setError] = useState("");
	function options() {
		const style = templates.find((item) => item.id === template)?.data;
		return optionsSchema.parse({
			language,
			minLength: Number(minimum),
			maxLength: Number(maximum),
			maxClips: Number(count),
			creatorId: creator === "none" ? null : creator,
			templateId: template === "default" ? null : template,
			...(style ? { style } : {}),
		});
	}
	async function submit(files: boolean) {
		setError("");
		try {
			await act(
				files
					? { type: "importFiles", options: options() }
					: { type: "importUrl", url, options: options() },
			);
			onOpenChange(false);
			setUrl("");
		} catch (error) {
			setError(error instanceof Error ? error.message : String(error));
		}
	}
	return (
		<Dialog open={open} onOpenChange={onOpenChange} closeOnOutsidePress={false}>
			<DialogBackdrop className="dialog-backdrop" />
			<DialogFrame
				title="Import video"
				description="Choose a video from your Mac or paste a YouTube, Twitch or Kick link."
				footer={
					<>
						<DialogClose>Cancel</DialogClose>
						<Button
							className="primary"
							onClick={() => submit(false)}
							disabled={!url.trim()}
						>
							Find clips
						</Button>
					</>
				}
			>
				<TextField
					label="Video link"
					value={url}
					onChange={setUrl}
					placeholder="https://youtube.com/watch?v=…"
				/>
				<Button className="file-picker-button" onClick={() => submit(true)}>
					<Icon name="video" /> Choose video files
				</Button>
				<Collapsible className="import-options" aria-label="Import options">
					<CollapsibleTrigger>
						Options · {language === "en" ? "English" : "Arabic"} · {minimum}–{maximum}{" "}
						seconds · {count} clips
					</CollapsibleTrigger>
					<CollapsiblePanel>
						<div className="form-grid">
							<Choice
								label="Spoken language"
								value={language}
								onChange={setLanguage}
								items={[
									["en", "English"],
									["ar", "Arabic"],
								]}
							/>
							<Choice
								label="Creator"
								value={creator}
								onChange={setCreator}
								items={[
									["none", "No creator"],
									...creators.map((creator) => [creator.id, creator.name] as const),
								]}
							/>
							<Choice
								label="Caption template"
								value={template}
								onChange={setTemplate}
								items={[
									["default", "Bounce · blurred background"],
									...templates.map((template) => [template.id, template.name] as const),
								]}
							/>
							<TextField
								label="Number of clips"
								type="number"
								value={count}
								onChange={setCount}
							/>
							<TextField
								label="Minimum seconds"
								type="number"
								value={minimum}
								onChange={setMinimum}
							/>
							<TextField
								label="Maximum seconds"
								type="number"
								value={maximum}
								onChange={setMaximum}
							/>
						</div>
					</CollapsiblePanel>
				</Collapsible>
				{error && (
					<p role="alert" className="error-banner">
						{error}
					</p>
				)}
				<p className="muted import-privacy">
					Speech runs locally. Transcript excerpts go only to your selected AI provider.
					Nothing posts automatically.
				</p>
			</DialogFrame>
		</Dialog>
	);
}
