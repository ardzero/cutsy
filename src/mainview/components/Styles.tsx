import { useState } from "react";
import { Button, Choice, TextField } from "./controls";
import { styleSchema, type Action, type Entity, type Style } from "../../shared/model";

const buttonClass =
	"rounded-lg border border-[var(--border)] px-4 py-2 text-[15px] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";

export const Styles = ({
	templates,
	act,
}: {
	templates: Entity[];
	act: (action: Action) => Promise<unknown>;
}) => {
	const [selected, setSelected] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [style, setStyle] = useState<Style>(() => styleSchema.parse({}));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [editing, setEditing] = useState(false);
	const handleEdit = (template?: Entity) => {
		setSelected(template?.id ?? null);
		setName(template?.name ?? "New style");
		const parsed = styleSchema.safeParse(template?.data ?? {});
		setStyle(parsed.success ? parsed.data : styleSchema.parse({}));
		setError(
			parsed.success ? "" : "This style has invalid settings. Defaults are shown.",
		);
		setEditing(true);
	};
	const handleSave = async () => {
		setBusy(true);
		setError("");
		try {
			const data = styleSchema.parse(style);
			if (!name.trim()) throw new Error("Enter a style name");
			await act({
				type: "saveEntity",
				entity: {
					...(selected ? { id: selected } : {}),
					kind: "template",
					name: name.trim(),
					data,
				},
			});
			setEditing(false);
		} catch (cause) {
			setError(String(cause));
		} finally {
			setBusy(false);
		}
	};
	const handleDelete = async (id: string) => {
		setBusy(true);
		setError("");
		try {
			await act({ type: "deleteEntity", id });
		} catch (cause) {
			setError(String(cause));
		} finally {
			setBusy(false);
		}
	};
	return (
		<section className="space-y-6" aria-label="Styles">
			{error && <p role="alert">{error}</p>}
			{editing ? (
				<form
					className="grid max-w-3xl gap-5"
					onSubmit={(event) => {
						event.preventDefault();
						void handleSave();
					}}
				>
					<div className="flex justify-between gap-4">
						<Button
							className={buttonClass}
							type="button"
							disabled={busy}
							onClick={() => setEditing(false)}
						>
							Back to Styles
						</Button>
						<Button className={buttonClass} type="submit" disabled={busy}>
							Save changes
						</Button>
					</div>
					<TextField label="Style name" value={name} onChange={setName} />
					<Choice
						label="Layout"
						value={style.layout}
						onChange={(value) =>
							setStyle((current) => ({ ...current, layout: value as Style["layout"] }))
						}
						items={[
							["blur", "Blurred fill"],
							["crop", "Fill frame"],
							["gameplay", "Gaming"],
							["facecam", "Facecam"],
							["podcast", "Podcast split"],
						]}
					/>
					<Choice
						label="Caption animation"
						value={style.preset}
						onChange={(value) =>
							setStyle((current) => ({ ...current, preset: value as Style["preset"] }))
						}
						items={[
							["bounce", "Bounce"],
							["clean", "Clean"],
							["hype", "Hype"],
						]}
					/>
					<TextField
						label="Font"
						value={style.font}
						onChange={(font) => setStyle((current) => ({ ...current, font }))}
					/>
					{(
						[
							["fontSize", "Caption size"],
							["captionY", "Caption height percent"],
						] as const
					).map(([key, label]) => (
						<TextField
							key={key}
							label={label}
							type="number"
							value={String(style[key])}
							onChange={(value) =>
								setStyle((current) => ({ ...current, [key]: Number(value) }))
							}
						/>
					))}
					{(
						[
							["color", "Text color"],
							["highlight", "Highlight color"],
						] as const
					).map(([key, label]) => (
						<TextField
							key={key}
							label={label}
							type="color"
							value={style[key]}
							onChange={(value) => setStyle((current) => ({ ...current, [key]: value }))}
						/>
					))}
					{(
						[
							["captions", "Captions"],
							["hook", "Heading"],
						] as const
					).map(([key, label]) => (
						<Choice
							key={key}
							label={label}
							value={String(style[key])}
							onChange={(value) =>
								setStyle((current) => ({ ...current, [key]: value === "true" }))
							}
							items={[
								["true", "Show"],
								["false", "Hide"],
							]}
						/>
					))}
				</form>
			) : (
				<>
					<div className="flex items-center justify-between">
						<p>Your saved looks, ready for the next video.</p>
						<Button className={buttonClass} onClick={() => handleEdit()}>
							New style
						</Button>
					</div>
					<div className="grid gap-5 md:grid-cols-3">
						{templates.map((template) => (
							<article
								key={template.id}
								className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
							>
								<h2>{template.name}</h2>
								<div className="flex flex-wrap gap-3">
									<Button
										className={buttonClass}
										disabled={busy}
										onClick={() => handleEdit(template)}
									>
										Edit style
									</Button>
									<Button
										className={buttonClass}
										disabled={busy}
										onClick={() => void handleDelete(template.id)}
									>
										Delete style
									</Button>
								</div>
							</article>
						))}
					</div>
					{templates.length === 0 && (
						<p>No saved styles yet. Create one to use it from the video composer.</p>
					)}
				</>
			)}
		</section>
	);
};
