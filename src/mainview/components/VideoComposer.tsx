import { ImportOptions, useImportOptions } from "./ImportOptions";
import { useState } from "react";
import {
	Collapsible,
	CollapsibleTrigger,
	CollapsiblePanel,
} from "@ui-sdk/react/collapsible";
import { Input, Button, Choice } from "./controls";
import { LibraryIcon } from "./LibraryIcon";
import { type Action, type Snapshot } from "../../shared/model";

export function VideoComposer({
	data,
	act,
	variant,
}: {
	data: Snapshot;
	act: (action: Action) => Promise<unknown>;
	variant: "big" | "compact";
}) {
	const [url, setUrl] = useState("");
	const [creator, setCreator] = useState("none");
	const [template, setTemplate] = useState("default");
	const form = useImportOptions();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function submit(files: boolean) {
		setBusy(true);
		setError("");
		try {
			const style = data.templates.find((item) => item.id === template)?.data;
			const options = form.options({
				creatorId: creator === "none" ? null : creator,
				templateId: template === "default" ? null : template,
				...(style ? { style } : {}),
			});
			await act(
				files ? { type: "importFiles", options } : { type: "importUrl", url, options },
			);
			if (!files) setUrl("");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(false);
		}
	}
	return (
		<form
			className={`composer ${variant}`}
			onSubmit={(event) => {
				event.preventDefault();
				void submit(false);
			}}
		>
			<div className="composer-input">
				<LibraryIcon name="link" />
				<Input
					id="url"
					aria-label="Video link"
					placeholder="Paste a YouTube, Twitch or Kick video link"
					value={url}
					onValueChange={setUrl}
					autoComplete="off"
				/>
			</div>
			<Collapsible>
				<div className="composer-bar">
					<Button className="chip" disabled={busy} onClick={() => void submit(true)}>
						<LibraryIcon name="up" />
						Upload
					</Button>
					<div className="composer-pick">
						<Choice
							label="File under streamer"
							leading={<LibraryIcon name="user" />}
							value={creator}
							onChange={setCreator}
							items={[
								["none", "No streamer"],
								...data.creators.map((item) => [item.id, item.name] as const),
							]}
						/>
					</div>
					{
						<div className="composer-pick">
							<Choice
								label="Style"
								leading={
									<span className="style-mini" aria-hidden="true">
										<b>CLIP</b>
										<b>THIS</b>
									</span>
								}
								value={template}
								onChange={setTemplate}
								items={[
									["default", "Style Bounce"],
									...data.templates.map((item) => [item.id, item.name] as const),
								]}
							/>
						</div>
					}
					<span className="grow" />
					<CollapsibleTrigger
						className="chip chip-ic"
						aria-label="Options"
						title="Options"
					>
						<LibraryIcon name="sliders" />
					</CollapsibleTrigger>
					<Button type="submit" className="btn primary" disabled={busy || !url.trim()}>
						<LibraryIcon name="scissors" />
						{busy ? "Adding…" : "Make clips"}
					</Button>
				</div>
				<CollapsiblePanel>
					<ImportOptions form={form} arabicReady={data.tools["speech-ar"]} />
				</CollapsiblePanel>
			</Collapsible>
			{error && (
				<p className="err" role="alert">
					{error}
				</p>
			)}
		</form>
	);
}
