import { useCallback, useSyncExternalStore } from "react";
import {
	stagedSelectionSchema,
	importPreviewSchema,
	type Action,
	type ImportPreview,
	type ImportOptions,
	type StagedFile,
} from "../../shared/model";
import { api } from "./api";
import { pickLinks, isChannel, channelNote } from "../../shared/import-links";

interface LinkDraft {
	id: string;
	url: string;
	state: "wait" | "ok" | "bad";
	info?: ImportPreview;
	error?: string;
}
interface Draft {
	files: StagedFile[];
	links: LinkDraft[];
	input: string;
	note: string;
	busy: boolean;
	queued: boolean;
}
const cache = new Map<string, Draft>();
const listeners = new Map<string, Set<() => void>>();
const pending = new Map<string, Promise<ImportPreview>>();
const fresh = (): Draft => ({
	files: [],
	links: [],
	input: "",
	note: "",
	busy: false,
	queued: false,
});
function read(key: string): Draft {
	if (!cache.has(key)) cache.set(key, fresh());
	return cache.get(key)!;
}
function update(key: string, change: (draft: Draft) => Draft) {
	cache.set(key, change(read(key)));
	for (const notify of listeners.get(key) ?? []) notify();
}
export function resetImportDrafts() {
	cache.clear();
	pending.clear();
}
const fullLink = (url: string) =>
	/[?&]v=[\w-]{11}\b|youtu\.be\/[\w-]{11}\b|\/(shorts|live|embed)\/[\w-]{11}\b|twitch\.tv\/videos\/\d{6,}|clips\.twitch\.tv\/\w|twitch\.tv\/\w+\/clip\/\w|kick\.com\/[\w-]+\/(videos?|clips?)\/[\w-]{6,}/i.test(
		url,
	);
type Act = (action: Action) => Promise<unknown>;
export function useImportDraft(key: string, act: Act) {
	const subscribe = useCallback(
		(notify: () => void) => {
			const group = listeners.get(key) ?? new Set();
			group.add(notify);
			listeners.set(key, group);
			return () => {
				group.delete(notify);
			};
		},
		[key],
	);
	const snapshot = useCallback(() => read(key), [key]);
	const draft = useSyncExternalStore(subscribe, snapshot, snapshot);
	const lookup = useCallback(
		(link: LinkDraft) => {
			let promise = pending.get(link.url);
			if (!promise) {
				promise = act({ type: "previewImportUrl", url: link.url }).then((value) =>
					importPreviewSchema.parse(value),
				);
				pending.set(link.url, promise);
				void promise.finally(() => pending.delete(link.url)).catch(() => {});
			}
			return promise.then(
				(info) => {
					update(key, (d) => ({
						...d,
						links: d.links.map((item) =>
							item.id === link.id
								? { ...item, state: "ok", info, error: undefined }
								: item,
						),
					}));
					return info;
				},
				(error) => {
					update(key, (d) => ({
						...d,
						links: d.links.map((item) =>
							item.id === link.id
								? {
										...item,
										state: "bad",
										error: error instanceof Error ? error.message : String(error),
									}
								: item,
						),
					}));
					throw error;
				},
			);
		},
		[act, key],
	);
	const addLink = useCallback(
		(raw: string): LinkDraft | undefined => {
			const url = pickLinks(raw)[0];
			if (!url) {
				update(key, (d) => ({
					...d,
					note: raw.length > 10 ? "Paste a full YouTube, Twitch or Kick video link." : "",
				}));
				return;
			}
			if (isChannel(url)) {
				update(key, (d) => ({ ...d, note: channelNote }));
				return;
			}
			const current = read(key);
			const existing = current.links.find(
				(item) => item.url === url && item.state !== "bad",
			);
			if (existing) {
				update(key, (d) => ({ ...d, input: "", note: "" }));
				return existing;
			}
			if (
				current.files.length +
					current.links.filter((item) => item.state !== "bad").length >=
				5
			) {
				update(key, (d) => ({
					...d,
					note: "You can send up to 5 videos at a time. Remove one first.",
				}));
				return;
			}
			const link: LinkDraft = { id: crypto.randomUUID(), url, state: "wait" };
			update(key, (d) => ({ ...d, links: [...d.links, link], input: "", note: "" }));
			void lookup(link).catch(() => {});
			return link;
		},
		[key, lookup],
	);
	const dropFiles = async (files: File[]) => {
		let duplicate = false;
		if (read(key).busy)
			throw Error("Wait for the current import to finish before dropping more videos.");
		update(key, (d) => ({ ...d, busy: true, note: "" }));
		try {
			for (const file of files) {
				const draft = read(key);
				if (
					draft.files.some((item) => item.name === file.name && item.size === file.size)
				) {
					duplicate = true;
					continue;
				}
				if (
					draft.files.length +
						draft.links.filter((item) => item.state !== "bad").length >=
					5
				)
					throw Error("You can add up to five videos.");
				if (!file.size) throw Error("The dropped file is empty.");
				const id = crypto.randomUUID();
				try {
					const chunkSize = 1024 * 1024;
					for (let offset = 0; offset < file.size; offset += chunkSize) {
						const blob = file.slice(offset, offset + chunkSize);
						const base64 = await new Promise<string>((resolve, reject) => {
							const reader = new FileReader();
							reader.onload = () => resolve(String(reader.result).split(",")[1]!);
							reader.onerror = () => reject(reader.error);
							reader.readAsDataURL(blob);
						});
						const staged = await api.dropChunk({
							id,
							name: file.name,
							size: file.size,
							offset,
							base64,
						});
						if (staged)
							update(key, (d) => ({ ...d, files: [...d.files, staged], note: "" }));
						else
							update(key, (d) => ({
								...d,
								note:
									"Copying " +
									file.name +
									" · " +
									Math.floor(((offset + blob.size) * 100) / file.size) +
									"%",
							}));
					}
				} catch (error) {
					await api.action({ type: "discardImportFile", id }).catch(() => {});
					throw error;
				}
			}
		} finally {
			update(key, (d) => ({
				...d,
				busy: false,
				note: duplicate
					? "Skipped files with the same name and size as an attachment."
					: "",
			}));
		}
	};
	async function chooseFiles() {
		if (read(key).busy) return;
		const current = read(key);
		update(key, (d) => ({ ...d, busy: true, note: "" }));
		try {
			const selected = stagedSelectionSchema.parse(
				await act({
					type: "pickImportFiles",
					existing: current.files.map((file) => file.id),
					linkCount:
						current.links.filter((link) => link.state !== "bad").length +
						(pickLinks(current.input).length ? 1 : 0),
				}),
			);
			update(key, (d) => ({
				...d,
				files: [...d.files, ...selected.files],
				note: selected.skipped
					? "You can send up to 5 videos at a time. Start these, then add more."
					: "",
			}));
		} finally {
			update(key, (d) => ({ ...d, busy: false }));
		}
	}
	async function removeFile(id: string) {
		await act({ type: "discardImportFile", id });
		update(key, (d) => ({
			...d,
			note: "",
			files: d.files.filter((file) => file.id !== id),
		}));
	}
	function removeLink(id: string) {
		update(key, (d) => ({
			...d,
			links: d.links.filter((link) => link.id !== id),
			note: "",
		}));
	}
	async function submit(options: ImportOptions) {
		if (read(key).busy) throw new Error("An import is already in progress.");
		if (read(key).input.trim() && !addLink(read(key).input))
			throw new Error(
				read(key).note || "Paste a full YouTube, Twitch or Kick video link.",
			);
		const current = read(key);
		if (!current.files.length && !current.links.length)
			throw new Error("Add a video link or choose a video file first.");
		update(key, (d) => ({
			...d,
			busy: true,
			queued: d.links.some((link) => link.state === "wait"),
		}));
		try {
			await Promise.all(
				current.links.filter((link) => link.state === "wait").map(lookup),
			);

			const ready = read(key);
			const failed = ready.links.find((link) => link.state === "bad");
			if (failed)
				throw new Error(
					failed.error ?? "That link could not be used. Remove it and try again.",
				);
			await act({
				type: "importBatch",
				fileIds: ready.files.map((file) => file.id),
				urls: ready.links.map((link) => link.url),
				options,
			});
			update(key, () => fresh());
		} finally {
			update(key, (d) => ({ ...d, busy: false, queued: false }));
		}
	}
	return {
		draft,
		setInput: (input: string) => {
			if (read(key).busy) return;
			update(key, (d) => ({ ...d, input, note: "" }));
			const url = pickLinks(input)[0];
			if (url && fullLink(url)) addLink(input);
		},
		addLink,
		chooseFiles,
		dropFiles,
		removeFile,
		removeLink,
		submit,
		canSubmit:
			!draft.busy &&
			(draft.files.length > 0 || draft.links.length > 0 || Boolean(draft.input.trim())),
	};
}
