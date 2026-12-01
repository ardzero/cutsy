import { useState } from "react";
import {
	Dialog,
	DialogBackdrop,
	DialogContent,
	DialogTitle,
	DialogDescription,
	DialogClose,
} from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { optionsSchema, type Action, type Entity } from "../../shared/model";
import { Button, TextField, Choice } from "./controls";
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
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
	}
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogBackdrop className="dialog-backdrop" />
			<DialogContent className="dialog-panel">
				<DialogTitle>Find your next great clip</DialogTitle>
				<DialogDescription>
					Start with a video or a link. Cutsy keeps your workspace on this Mac.
				</DialogDescription>
				<TextField
					label="Video link"
					value={url}
					onChange={setUrl}
					placeholder="YouTube, Twitch or Kick link"
				/>
				<div className="button-row">
					<Button
						className="primary"
						onClick={() => submit(false)}
						disabled={!url.trim()}
					>
						Find clips from link
					</Button>
					<Button onClick={() => submit(true)}>Choose video files</Button>
				</div>
				<div className="section-rule" />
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
							...creators.map((c) => [c.id, c.name] as const),
						]}
					/>
					<Choice
						label="Caption template"
						value={template}
						onChange={setTemplate}
						items={[
							["default", "Bounce · blurred background"],
							...templates.map((t) => [t.id, t.name] as const),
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
				{error && (
					<p role="alert" className="error-banner">
						{error}
					</p>
				)}
				<Field>
					<FieldLabel>Private by default</FieldLabel>
					<p className="muted">
						Speech runs locally. Transcript excerpts go only to your selected AI provider.
						Nothing posts until you configure posting.
					</p>
				</Field>
				<DialogClose>Cancel</DialogClose>
			</DialogContent>
		</Dialog>
	);
}
