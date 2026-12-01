import { useState } from "react";
import { Button, TextField, Choice, Empty } from "./controls";
import type { Entity, Action } from "../../shared/model";
export function Creators({
	creators,
	act,
}: {
	creators: Entity[];
	act: (action: Action) => Promise<unknown>;
}) {
	const [editing, setEditing] = useState<Entity | null>(null);
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const [channel, setChannel] = useState("");
	const [language, setLanguage] = useState("en");
	const [game, setGame] = useState("");
	function edit(entity?: Entity) {
		setEditing(entity ?? null);
		setAdding(true);
		setName(entity?.name ?? "");
		setChannel(String(entity?.data.channel ?? ""));
		setLanguage(String(entity?.data.language ?? "en"));
		setGame(String(entity?.data.game ?? ""));
	}
	async function save() {
		await act({
			type: "saveEntity",
			entity: {
				id: editing?.id,
				kind: "creator",
				name,
				data: { ...editing?.data, channel, language, game },
			},
		});
		setAdding(false);
	}
	return (
		<section>
			<div className="section-heading">
				<div>
					<h1>Your creators</h1>
					<p className="muted">
						Keep channels, clip preferences and posting rules together.
					</p>
				</div>
				<Button className="primary" onClick={() => edit()}>
					Add creator
				</Button>
			</div>
			{adding && (
				<section className="panel creator-form">
					<h2>{editing ? "Edit creator" : "New creator"}</h2>
					<div className="form-grid">
						<TextField label="Creator name" value={name} onChange={setName} />
						<TextField label="Channel link" value={channel} onChange={setChannel} />
						<Choice
							label="Creator spoken language"
							value={language}
							onChange={setLanguage}
							items={[
								["en", "English"],
								["ar", "Arabic"],
							]}
						/>
						<TextField label="Game or topic" value={game} onChange={setGame} />
					</div>
					<div className="button-row">
						<Button className="primary" onClick={save} disabled={!name.trim()}>
							Save creator
						</Button>
						<Button onClick={() => setAdding(false)}>Cancel changes</Button>
					</div>
				</section>
			)}
			{creators.length ? (
				<div className="creator-grid">
					{creators.map((creator) => (
						<article className="panel creator-card" key={creator.id}>
							<div className="creator-avatar" aria-hidden="true">
								{creator.name.slice(0, 1).toUpperCase()}
							</div>
							<h2>{creator.name}</h2>
							<p className="muted">{String(creator.data.game || "No game selected")}</p>
							<p className="path">
								{String(creator.data.channel || "No channel linked")}
							</p>
							<Button onClick={() => edit(creator)}>Edit {creator.name}</Button>
						</article>
					))}
				</div>
			) : (
				!adding && (
					<Empty title="A home for every creator">
						Add a creator to save their channels and preferred clipping settings.
					</Empty>
				)
			)}
		</section>
	);
}
