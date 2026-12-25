import { useState } from "react";
import {
	Combobox,
	ComboboxChip,
	ComboboxChipRemove,
	ComboboxChips,
	ComboboxContent,
	ComboboxCreate,
	ComboboxInput,
	ComboboxItem,
	ComboboxItemIndicator,
	ComboboxList,
	ComboboxTrigger,
	ComboboxValue,
} from "@ui-sdk/react/combobox";
import { api } from "../lib/api";
import { errorText } from "../lib/store";
import { Icon, Skeletons, SkeletonText, inputClass } from "../ui/kit";
import { cn } from "cn";

export const MAX_MODELS = 5;

type Draft = { provider: string; baseUrl: string; key?: string };

/* Provider errors often embed a JSON body. Keep the status and its message, e.g. "HTTP 403: Permission denied on the service." */
const shortError = (error: string) => {
	const message = error.match(/"message":\s*"([^"]+)"/)?.[1];
	const head = error.split("{")[0]!.trim().replace(/:$/, "");
	return message ? `${head}: ${message}` : error.slice(0, 200);
};
type Found = { draft: string; models: string[]; error: string };

/* Searchable multi-select for AI models. Chip order is the fallback order, so the first chip is tried first.
   Models load from the provider the first time the list opens for a given provider, endpoint and key. */
export const ModelPicker = ({
	ids,
	onChange,
	draft,
	disabled,
}: {
	ids: string[];
	onChange: (ids: string[]) => void;
	draft: Draft;
	disabled?: boolean;
}) => {
	const draftKey = JSON.stringify(draft);
	const [found, setFound] = useState<Found | null>(null);
	const [loading, setLoading] = useState(false);
	const current = found?.draft === draftKey ? found : null;
	const options = [...new Set([...ids, ...(current?.models ?? [])])];
	const handleOpen = async (open: boolean) => {
		if (!open || current || loading) return;
		setLoading(true);
		try {
			const result = await api.action({ type: "listModels", draft });
			setFound({
				draft: draftKey,
				models: Array.isArray(result) ? result.map(String) : [],
				error: "",
			});
		} catch (error) {
			setFound({ draft: draftKey, models: [], error: errorText(error) });
		} finally {
			setLoading(false);
		}
	};
	const status = current?.error
		? `Couldn't load models (${shortError(current.error)}). Check your key, or type a model ID.`
		: current && !current.models.length
			? "No models found. Type a model ID to add it."
			: "";
	return (
		<Combobox
			multiple
			value={ids}
			onValueChange={(next) => onChange((next as string[]) ?? [])}
			onOpenChange={handleOpen}
			maxSelected={MAX_MODELS}
			itemToLabel={(value) => String(value)}
			disabled={disabled}
		>
			<div className="flex items-start gap-1">
				<ComboboxChips
					className={cn(
						inputClass,
						"flex h-auto min-h-10 flex-wrap items-center gap-1.5 py-1.5 pl-1.5 focus-within:border-fg/60 focus-within:ring-2 focus-within:ring-line",
					)}
				>
					<ComboboxValue>
						{(state) =>
							(state.value as string[]).map((value, index) => (
								<ComboboxChip
									key={value}
									value={value}
									className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md bg-strong pr-1 pl-2 text-[13px] data-highlighted:ring-2 data-highlighted:ring-fg/40"
								>
									<span className="text-[11px] text-dim tabular-nums">{index + 1}</span>
									<span className="truncate">{value}</span>
									<ComboboxChipRemove
										aria-label={`Remove ${value}`}
										className="grid size-5 place-items-center rounded hover:bg-muted"
									>
										<Icon name="x" className="size-3" />
									</ComboboxChipRemove>
								</ComboboxChip>
							))
						}
					</ComboboxValue>
					<ComboboxInput
						id="ai-models"
						placeholder={ids.length ? "Add a fallback…" : "Search or type a model ID…"}
						className="h-7 w-0 min-w-20 flex-1 bg-transparent px-1.5 text-sm outline-none placeholder:text-faint"
					/>
				</ComboboxChips>
				<ComboboxTrigger
					aria-label="Show models"
					className="grid size-10 flex-none place-items-center rounded-[10px] text-dim hover:bg-muted"
				>
					<Icon name="caret" className="size-3.5" />
				</ComboboxTrigger>
			</div>
			<ComboboxContent className="glass z-50 flex max-h-[min(320px,var(--available-height))] w-(--anchor-width) flex-col overflow-visible rounded-xl border border-line bg-transparent p-0 text-text shadow-2xl">
				<div className="min-h-0 overflow-auto p-1">
					{status && (
						<p className="flex items-center gap-2 px-2.5 py-2 text-[13px] text-dim">
							{status}
						</p>
					)}
					{loading && (
						<Skeletons label="Loading models" count={5}>
							<div className="flex h-9 items-center px-2.5 text-sm">
								<SkeletonText className="w-48" />
							</div>
						</Skeletons>
					)}
					<ComboboxList>
						{options.map((model) => (
							<ComboboxItem
								key={model}
								value={model}
								className="group/item flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm data-disabled:opacity-45 data-highlighted:bg-muted"
							>
								<span className="min-w-0 flex-1 truncate">{model}</span>
								<ComboboxItemIndicator>
									<Icon name="check" className="size-3.5" />
								</ComboboxItemIndicator>
							</ComboboxItem>
						))}
						<ComboboxCreate
							minLength={1}
							onCreate={(query) => {
								const id = query.trim();
								if (id && ids.length < MAX_MODELS && !ids.includes(id))
									onChange([...ids, id]);
							}}
							className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm data-highlighted:bg-muted"
						>
							{(state) => (
								<>
									<Icon name="plus" className="size-3.5 text-dim" />
									Use “{state.query.trim()}”
								</>
							)}
						</ComboboxCreate>
					</ComboboxList>
				</div>
			</ComboboxContent>
		</Combobox>
	);
};
