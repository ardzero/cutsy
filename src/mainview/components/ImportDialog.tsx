import { useImportDraft } from "../lib/import-drafts";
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
	const {
		draft,
		setInput,
		chooseFiles,
		removeFile,
		removeLink,
		submit: submitDraft,
		canSubmit,
	} = useImportDraft("dialog", act);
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
	const handleSubmit = async () => {
		setError("");
		try {
			await submitDraft(options());
			onOpenChange(false);
		} catch (error) {
			setError(error instanceof Error ? error.message : String(error));
		}
	};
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
							onClick={() => void handleSubmit()}
							disabled={!canSubmit}
						>
							Find clips
						</Button>
					</>
				}
			>
				<TextField
					label="Video link"
					value={draft.input}
					onChange={setInput}
					placeholder="https://youtube.com/watch?v=…"
				/>
				<Button
					className="file-picker-button"
					disabled={draft.busy}
					onClick={() => void chooseFiles().catch((error) => setError(String(error)))}
				>
					<Icon name="video" /> Choose video files
				</Button>
				<div className="flex flex-col gap-2 py-2" aria-label="Video attachments">
					{draft.files.map((file) => (
						<div key={file.id} className="flex items-center justify-between gap-2">
							<span>{file.name}</span>
							<Button
								disabled={draft.busy}
								aria-label={`Remove ${file.name}`}
								onClick={() =>
									void removeFile(file.id).catch((error) => setError(String(error)))
								}
							>
								×
							</Button>
						</div>
					))}
					{draft.links.map((link) => (
						<div key={link.id} className="flex items-center justify-between gap-2">
							<span className="truncate">
								{link.info?.title ?? link.url} ·{" "}
								{link.state === "wait"
									? "Checking…"
									: link.state === "bad"
										? link.error
										: "Ready"}
							</span>
							<Button
								disabled={draft.busy}
								aria-label={`Remove ${link.url}`}
								onClick={() => removeLink(link.id)}
							>
								×
							</Button>
						</div>
					))}
				</div>
				{draft.note && <p role="status">{draft.note}</p>}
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
