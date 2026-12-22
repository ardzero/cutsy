import { useState } from "react";
import type { Snapshot, Action } from "../../shared/model";
import { formatCount, timeAgo, useUsage } from "../app/data";
import { invalidateResources } from "../lib/resource";
import { ask } from "../ui/dialog";
import { BarChart } from "../ui/BarChart";
import { Button, Card, FieldRow, Select, TextInput, Spinner } from "../ui/kit";
import { providers } from "../../shared/providers";

const choices = Object.entries(providers).map(([value, { label }]) => ({ value, label }));

export const AIForm = ({
	ai,
	act,
}: {
	ai: Snapshot["ai"];
	act: (action: Action) => Promise<unknown>;
}) => {
	const [provider, setProvider] = useState(ai.provider);
	const [models, setModels] = useState(ai.models.join(", "));
	const [baseUrl, setBaseUrl] = useState(ai.baseUrl);
	const [key, setKey] = useState("");
	const [found, setFound] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const saved = ai.provider === provider;
	const ids = [
		...new Set(
			models
				.split(",")
				.map((m) => m.trim())
				.filter(Boolean),
		),
	];
	const handleProvider = (next: string) => {
		setProvider(next);
		setModels(next === ai.provider ? ai.models.join(", ") : "");
		setBaseUrl(next === ai.provider ? ai.baseUrl : "");
		setKey("");
		setFound([]);
		setMessage("");
	};
	const handleAction = async (mode: "save" | "listModels" | "testAI" | "remove") => {
		if (
			mode === "remove" &&
			!(await ask(
				"Remove API key?",
				"Cutsy will delete this provider’s saved key from Keychain.",
				"Remove key",
				true,
			))
		)
			return;
		setBusy(true);
		setMessage("");
		try {
			if (mode === "listModels") {
				const result = await act({
					type: "listModels",
					draft: { provider, baseUrl: baseUrl.trim(), key: key.trim() || undefined },
				});
				const list = Array.isArray(result) ? result.map(String) : [];
				setFound(list);
				setMessage(
					list.length
						? "Choose a model below, then save your changes."
						: "No models found.",
				);
				return;
			}
			await act(
				mode === "remove"
					? {
							type: "saveAI",
							provider: ai.provider,
							models: ai.models,
							baseUrl: ai.baseUrl,
							key: "",
						}
					: {
							type: "saveAI",
							provider,
							models: ids,
							baseUrl: baseUrl.trim(),
							...(key.trim() ? { key: key.trim() } : {}),
						},
			);
			setKey("");
			invalidateResources("snapshot:usage");
			if (mode === "save" || mode === "remove") {
				setMessage(mode === "save" ? "AI settings saved." : "API key removed.");
				return;
			}
			const result = await act({ type: "testAI" });
			setMessage(
				result && typeof result === "object" && "busy" in result && result.busy
					? "Provider busy. Try again later."
					: "Connection works.",
			);
		} catch {
			setMessage("");
		} finally {
			setBusy(false);
		}
	};
	const changedEndpoint =
		saved && ai.hasKey && baseUrl.trim() !== ai.baseUrl && !key.trim();
	const invalid =
		changedEndpoint ||
		ids.some((id) => id.length > 120) ||
		!ids.length ||
		ids.length > 5 ||
		(provider === "custom" && !baseUrl.trim());
	return (
		<Card className="p-5">
			<h2 className="text-lg font-semibold">Your AI service</h2>
			<p className="mt-1 text-sm text-dim">
				Use a provider key or run a local model with Ollama or LM Studio.
			</p>
			<fieldset disabled={busy} className="mt-5 grid min-w-0 gap-4">
				<div className="grid items-start gap-4 lg:grid-cols-2">
					<FieldRow label="AI provider">
						<Select
							label="AI provider"
							value={provider}
							options={choices}
							onChange={handleProvider}
							disabled={busy}
						/>
					</FieldRow>
					<FieldRow
						label="API key"
						htmlFor="ai-key"
						help={
							saved && ai.hasKey
								? "Leave blank to keep your saved key."
								: "Saved in your system keychain. Optional for local models."
						}
					>
						<TextInput
							id="ai-key"
							type="password"
							autoComplete="off"
							maxLength={1000}
							value={key}
							onChange={(e) => {
								setKey(e.target.value);
								setFound([]);
							}}
						/>
					</FieldRow>
					<FieldRow
						label="Models in fallback order"
						htmlFor="ai-models"
						help={
							ids.length > 5 || ids.some((id) => id.length > 120)
								? "Use up to five IDs with at most 120 characters each."
								: "Enter up to five model IDs, separated by commas."
						}
					>
						<TextInput
							id="ai-models"
							value={models}
							onChange={(e) => setModels(e.target.value)}
						/>
					</FieldRow>
					<FieldRow
						label="Custom endpoint"
						htmlFor="ai-base"
						help={
							provider === "custom"
								? "Required for a custom provider."
								: "Leave blank for the provider default."
						}
					>
						<TextInput
							id="ai-base"
							value={baseUrl}
							maxLength={500}
							onChange={(e) => {
								setBaseUrl(e.target.value);
								setFound([]);
							}}
						/>
					</FieldRow>
				</div>
				{changedEndpoint && (
					<p className="text-sm text-bad">
						Enter a key for the new endpoint or remove your saved key first.
					</p>
				)}
				{found.length > 0 && (
					<Select
						label="Available models"
						value={ids[0] ?? ""}
						options={found.map((value) => ({ value, label: value }))}
						onChange={(value) =>
							setModels([value, ...ids.slice(1).filter((id) => id !== value)].join(", "))
						}
					/>
				)}
				<div className="flex flex-wrap items-center gap-2">
					<Button
						variant="primary"
						disabled={invalid}
						onClick={() => handleAction("save")}
					>
						Save AI settings
					</Button>
					<Button
						disabled={provider === "custom" && !baseUrl.trim()}
						onClick={() => handleAction("listModels")}
					>
						Find models
					</Button>
					<Button disabled={invalid} onClick={() => handleAction("testAI")}>
						Save and test connection
					</Button>
					{saved && ai.hasKey && (
						<Button variant="danger" onClick={() => handleAction("remove")}>
							Remove key
						</Button>
					)}
					{busy && <Spinner />}
				</div>
			</fieldset>
			<output className="mt-2 block text-sm text-dim empty:hidden">{message}</output>
		</Card>
	);
};

export const Usage = () => {
	const { data, error } = useUsage();
	if (!data) return error ? <p>{error}</p> : <Spinner />;
	const stats = [
		[data.ready ? data.provider : "Not set up", data.model],
		[formatCount(data.today_calls), "AI calls today"],
		[formatCount(data.today_tokens), "Tokens today"],
		[formatCount(data.calls_total), "Total AI calls"],
		[formatCount(data.tokens_total), "Total tokens"],
	];
	return (
		<>
			{data.problem && <p className="text-bad">{data.problem}</p>}
			<div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
				{stats.map(([value, label]) => (
					<Card key={label} className="min-w-0 p-4">
						<b className="block truncate text-lg" title={value}>
							{value}
						</b>
						<span className="block truncate text-xs text-dim" title={label}>
							{label}
						</span>
					</Card>
				))}
			</div>
			<Card className="p-5">
				<h2 className="font-semibold">Tokens per day</h2>
				<p className="text-sm text-dim">Last 30 days</p>
				<BarChart
					className="mt-4"
					label="Daily token usage"
					emptyText="No tokens used in the last 30 days"
					bars={data.daily.map(({ day, tokens, calls }) => ({
						key: day,
						label: day.slice(5),
						value: tokens,
						detail:
							day + " · " + tokens.toLocaleString() + " tokens · " + calls + " calls",
					}))}
				/>
			</Card>
			<div className="grid gap-4 lg:grid-cols-2">
				{(
					[
						["What it was used for", data.by_purpose],
						["By creator", data.by_creator],
					] as const
				).map(([title, rows]) => (
					<Card key={title} className="grid content-start gap-3 p-5">
						<h2 className="font-semibold">{title}</h2>
						{!rows.length && <p className="text-dim">No AI calls yet.</p>}
						{rows.map(([name, tokens, calls]) => (
							<div key={name}>
								<div className="flex justify-between gap-2 text-sm">
									<span className="truncate">{name}</span>
									<span className="shrink-0 text-dim">
										{calls} {calls === 1 ? "call" : "calls"} · {formatCount(tokens)}{" "}
										tokens
									</span>
								</div>
								<progress
									aria-label={name}
									className="h-1 w-full appearance-none [&::-webkit-progress-bar]:bg-strong [&::-webkit-progress-value]:bg-fg"
									value={tokens}
									max={rows[0]?.[1] || 1}
								/>
							</div>
						))}
					</Card>
				))}
			</div>
			<Card className="overflow-x-auto p-5">
				<h2 className="font-semibold">Recent AI activity</h2>
				{data.recent.length ? (
					<table className="mt-3 w-full text-left text-sm">
						<thead>
							<tr>
								{["When", "What", "Creator", "Video", "Tokens"].map((label) => (
									<th
										className="pr-4 pb-2 font-medium text-dim last:pr-0 last:text-right"
										key={label}
									>
										{label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{data.recent.map((row, i) => (
								<tr className="border-t border-line" key={row.t + "-" + i}>
									<td className="py-2 pr-4 whitespace-nowrap">{timeAgo(row.t)}</td>
									<td className="pr-4">{row.purpose}</td>
									<td className="pr-4">{row.creator_name || "None"}</td>
									<td className="max-w-80 truncate pr-4" title={row.where}>
										{row.where}
									</td>
									<td className="text-right tabular-nums">
										{row.tokens.toLocaleString()}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p className="mt-2 text-dim">No AI calls yet.</p>
				)}
			</Card>
		</>
	);
};
