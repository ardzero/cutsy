import { ImportOptions, useImportOptions } from "./ImportOptions";
import { useState } from "react";
import { Dialog, DialogBackdrop, DialogClose } from "@ui-sdk/react/dialog";
import {
	Collapsible,
	CollapsiblePanel,
	CollapsibleTrigger,
} from "@ui-sdk/react/collapsible";
import { type Action, type Entity } from "../../shared/model";
import { Button, TextField, Choice } from "./controls";
import { DialogFrame } from "./DialogFrame";
import { Icon } from "./Icon";

export function ImportDialog({
	open,
	onOpenChange,
	act,
	templates,
	creators,
	tools,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	act: (action: Action) => Promise<unknown>;
	templates: Entity[];
	creators: Entity[];
	tools?: Record<string, boolean>;
}) {
	const [url, setUrl] = useState("");
	const form = useImportOptions();
	const [creator, setCreator] = useState("none");
	const [template, setTemplate] = useState("default");
	const [error, setError] = useState("");
	function options() {
		const style = templates.find((item) => item.id === template)?.data;
		return form.options({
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
						Options · {form.values.language === "en" ? "English" : "Arabic"} ·{" "}
						{form.values.minimum}–{form.values.maximum} seconds · {form.values.count}{" "}
						clips
					</CollapsibleTrigger>
					<CollapsiblePanel>
						<div className="form-grid">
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
						</div>
						<ImportOptions form={form} arabicReady={tools?.["speech-ar"]} />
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
