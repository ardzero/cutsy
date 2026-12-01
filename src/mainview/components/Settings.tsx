import { useState } from "react";
import { Button, TextField, Choice } from "./controls";
import type { Action, Snapshot } from "../../shared/model";
const providerChoices = [
	["gemini", "Google AI Studio / Gemini"],
	["openai", "OpenAI"],
	["anthropic", "Claude"],
	["xai", "Grok"],
	["groq", "Groq"],
	["openrouter", "OpenRouter"],
	["deepseek", "DeepSeek"],
	["mistral", "Mistral"],
	["together", "Together AI"],
	["fireworks", "Fireworks AI"],
	["cerebras", "Cerebras"],
	["nvidia", "NVIDIA"],
	["moonshot", "Moonshot / Kimi"],
	["qwen", "Qwen"],
	["ollama", "Ollama · local"],
	["lmstudio", "LM Studio · local"],
	["custom", "Custom compatible endpoint"],
] as const;
export function Settings({
	data,
	act,
}: {
	data: Snapshot;
	act: (action: Action) => Promise<unknown>;
}) {
	const [provider, setProvider] = useState(data.ai.provider);
	const [models, setModels] = useState(data.ai.models.join(", "));
	const [baseUrl, setBaseUrl] = useState(data.ai.baseUrl);
	const [key, setKey] = useState("");
	const [result, setResult] = useState("");
	const [found, setFound] = useState<string[]>([]);
	async function saveAI() {
		await act({
			type: "saveAI",
			provider,
			models: models
				.split(",")
				.map((m) => m.trim())
				.filter(Boolean),
			baseUrl,
			...(key ? { key } : {}),
		});
		setKey("");
		setResult("AI settings saved. Your key stays in the OS Keychain.");
	}
	async function listModels() {
		await saveAI();
		const output = await act({ type: "listModels" });
		setFound(Array.isArray(output) ? output.map(String) : []);
	}
	return (
		<div className="settings-layout">
			<section className="panel">
				<h2>Your AI, your choice</h2>
				<p className="muted">
					Bring a key or use a local model. Cutsy adds no hosted service or AI
					subscription.
				</p>
				<Choice
					label="AI provider"
					value={provider}
					onChange={setProvider}
					items={providerChoices}
				/>
				<TextField
					label="Models in fallback order"
					value={models}
					onChange={setModels}
					description="Separate model IDs with commas. Cutsy tries them in order."
				/>
				<TextField
					label="Custom endpoint"
					value={baseUrl}
					onChange={setBaseUrl}
					placeholder="Leave empty for the provider default"
				/>
				<TextField
					label={data.ai.hasKey ? "Replace API key" : "API key"}
					value={key}
					onChange={setKey}
					type="password"
					description={
						data.ai.hasKey
							? "A key is already saved. Leave this empty to keep it."
							: "Stored in your OS Keychain. Never returned to this screen."
					}
				/>
				<div className="button-row">
					<Button className="primary" onClick={saveAI}>
						Save AI settings
					</Button>
					<Button onClick={listModels}>Find models</Button>
					<Button
						onClick={async () => {
							await saveAI();
							await act({ type: "testAI" });
							setResult("Connection works.");
						}}
					>
						Test connection
					</Button>
				</div>
				{found.length > 0 && (
					<Choice
						label="Available models"
						value={models.split(",")[0]?.trim() ?? ""}
						onChange={setModels}
						items={found.map((m) => [m, m])}
					/>
				)}
				<p role="status">{result}</p>
			</section>
			<section className="panel">
				<h2>Appearance</h2>
				<Choice
					label="Color theme"
					value={String(data.settings.theme ?? "system")}
					onChange={(theme) => {
						void act({ type: "saveSettings", settings: { theme } });
					}}
					items={[
						["system", "Follow macOS"],
						["dark", "Dark"],
						["light", "Light"],
					]}
				/>
				<Choice
					label="Transparency"
					value={data.settings.reduceTransparency ? "solid" : "glass"}
					onChange={(value) => {
						void act({
							type: "saveSettings",
							settings: { reduceTransparency: value === "solid" },
						});
					}}
					items={[
						["glass", "Glass surfaces"],
						["solid", "Solid surfaces · maximum readability"],
					]}
				/>
			</section>
			<section className="panel">
				<h2>Tools and speech models</h2>
				<p>
					Tools are pinned and checked before installation. English speech runs locally;
					Arabic is available as an optional model.
				</p>
				<div className="tool-list">
					{Object.entries(data.tools).map(([name, ready]) => (
						<div key={name}>
							<span>{name}</span>
							<span className={ready ? "success" : "muted"}>
								{ready ? "Installed" : "Not installed"}
							</span>
						</div>
					))}
				</div>
				<Button onClick={() => act({ type: "setupTools" })}>
					Install required tools and English model
				</Button>
			</section>
			<section className="panel">
				<h2>Workspace storage</h2>
				<p className="path">{data.storage.path}</p>
				<p>{(data.storage.free / 1073741824).toFixed(1)} GB free</p>
				<div className="button-row">
					<Button onClick={() => act({ type: "openStorage" })}>
						Open workspace folder
					</Button>
					<Button
						onClick={async () => {
							const path = await act({ type: "pickStorage" });
							if (path)
								setResult(`Workspace move requested to ${path}. Restart Cutsy to apply.`);
						}}
					>
						Move workspace
					</Button>
				</div>
			</section>
			<section className="panel">
				<h2>AI usage</h2>
				<p className="stat-number">
					{data.usage.reduce((sum, u) => sum + u.input + u.output, 0).toLocaleString()}{" "}
					tokens
				</p>
				<p>{data.usage.length} recorded calls</p>
				<div className="activity-list">
					{data.usage.slice(0, 12).map((u) => (
						<div key={u.id}>
							<strong>{u.purpose}</strong>
							<span>
								{u.model} · {(u.input + u.output).toLocaleString()} tokens
							</span>
						</div>
					))}
				</div>
			</section>
			<section className="panel">
				<h2>About Cutsy</h2>
				<p>Local-first clips, made on your Mac.</p>
				<p>GPL-3.0-only · version 0.1.0</p>
				<a href="https://github.com/ardzero/cutsy" target="_blank" rel="noreferrer">
					Source code
				</a>
				<p className="muted">
					Adapted from reference behavior and Glassrune styling, with credit to Writer
					Computer. Full licenses ship with the app.
				</p>
			</section>
		</div>
	);
}
