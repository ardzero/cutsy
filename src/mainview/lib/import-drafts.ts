import { useStore as useZustandStore } from "zustand";
import { channelNote, isChannel, pickLinks } from "../../shared/import-links";
import {
	importPreviewSchema,
	stagedSelectionSchema,
	type Action,
	type ImportOptions,
	type ImportPreview,
	type StagedFile,
} from "../../shared/model";
import { api } from "./api";
import { createStore, errorText } from "./store";

export const readBase64 = (blob: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});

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

const EMPTY: Draft = {
	files: [],
	links: [],
	input: "",
	note: "",
	busy: false,
	queued: false,
};
const drafts = createStore(new Map<string, Draft>());
const pending = new Map<string, Promise<ImportPreview>>();

const read = (key: string) => drafts.get().get(key) ?? EMPTY;
const update = (key: string, change: (draft: Draft) => Draft) =>
	drafts.set((cur) => new Map(cur).set(key, change(cur.get(key) ?? EMPTY)));

export const resetImportDrafts = () => {
	drafts.set(new Map());
	pending.clear();
};

const fullLink = (url: string) =>
	/[?&]v=[\w-]{11}\b|youtu\.be\/[\w-]{11}\b|\/(shorts|live|embed)\/[\w-]{11}\b|twitch\.tv\/videos\/\d{6,}|clips\.twitch\.tv\/\w|twitch\.tv\/\w+\/clip\/\w|kick\.com\/[\w-]+\/(videos?|clips?)\/[\w-]{6,}/i.test(
		url,
	);
const activeCount = (d: Draft) =>
	d.files.length + d.links.filter((l) => l.state !== "bad").length;

export const useImportDraft = (
	key: string,
	act: (action: Action) => Promise<unknown>,
) => {
	const draft = useZustandStore(drafts.box, (s) => s.value.get(key) ?? EMPTY);

	const patchLink = (id: string, patch: Partial<LinkDraft>) =>
		update(key, (d) => ({
			...d,
			links: d.links.map((item) => (item.id === id ? { ...item, ...patch } : item)),
		}));

	const lookup = (link: LinkDraft) => {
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
				patchLink(link.id, { state: "ok", info, error: undefined });
				return info;
			},
			(error) => {
				patchLink(link.id, { state: "bad", error: errorText(error) });
				throw error;
			},
		);
	};

	const addLink = (raw: string): LinkDraft | undefined => {
		const url = pickLinks(raw)[0];
		if (!url) {
			update(key, (d) => ({
				...d,
				note: raw.length > 10 ? "Paste a full YouTube, Twitch or Kick video link." : "",
			}));
			return;
		}
		if (isChannel(url)) return void update(key, (d) => ({ ...d, note: channelNote }));
		const current = read(key);
		const existing = current.links.find((l) => l.url === url && l.state !== "bad");
		if (existing) {
			update(key, (d) => ({ ...d, input: "", note: "" }));
			return existing;
		}
		if (activeCount(current) >= 5)
			return void update(key, (d) => ({
				...d,
				note: "You can send up to 5 videos at a time. Remove one first.",
			}));
		const link: LinkDraft = { id: crypto.randomUUID(), url, state: "wait" };
		update(key, (d) => ({ ...d, links: [...d.links, link], input: "", note: "" }));
		void lookup(link).catch(() => {});
		return link;
	};

	const dropFiles = async (files: File[]) => {
		let duplicate = false;
		if (read(key).busy)
			throw Error("Wait for the current import to finish before dropping more videos.");
		update(key, (d) => ({ ...d, busy: true, note: "" }));
		try {
			for (const file of files) {
				const current = read(key);
				if (current.files.some((f) => f.name === file.name && f.size === file.size)) {
					duplicate = true;
					continue;
				}
				if (activeCount(current) >= 5) throw Error("You can add up to five videos.");
				if (!file.size) throw Error("The dropped file is empty.");
				const id = crypto.randomUUID();
				try {
					for (let offset = 0; offset < file.size; offset += 1024 * 1024) {
						const blob = file.slice(offset, offset + 1024 * 1024);
						const staged = await api.dropChunk({
							id,
							name: file.name,
							size: file.size,
							offset,
							base64: await readBase64(blob),
						});
						update(key, (d) =>
							staged
								? { ...d, files: [...d.files, staged], note: "" }
								: {
										...d,
										note: `Copying ${file.name} · ${Math.floor(((offset + blob.size) * 100) / file.size)}%`,
									},
						);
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

	const chooseFiles = async () => {
		if (read(key).busy) return;
		const current = read(key);
		update(key, (d) => ({ ...d, busy: true, note: "" }));
		try {
			const selected = stagedSelectionSchema.parse(
				await act({
					type: "pickImportFiles",
					existing: current.files.map((f) => f.id),
					linkCount:
						current.links.filter((l) => l.state !== "bad").length +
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
	};

	const removeFile = async (id: string) => {
		await act({ type: "discardImportFile", id });
		update(key, (d) => ({
			...d,
			note: "",
			files: d.files.filter((f) => f.id !== id),
		}));
	};

	const removeLink = (id: string) =>
		update(key, (d) => ({
			...d,
			links: d.links.filter((l) => l.id !== id),
			note: "",
		}));

	const submit = async (options: ImportOptions) => {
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
			queued: d.links.some((l) => l.state === "wait"),
		}));
		try {
			await Promise.all(current.links.filter((l) => l.state === "wait").map(lookup));
			const ready = read(key);
			const failed = ready.links.find((l) => l.state === "bad");
			if (failed)
				throw new Error(
					failed.error ?? "That link could not be used. Remove it and try again.",
				);
			await act({
				type: "importBatch",
				fileIds: ready.files.map((f) => f.id),
				urls: ready.links.map((l) => l.url),
				options,
			});
			update(key, () => EMPTY);
		} finally {
			update(key, (d) => ({ ...d, busy: false, queued: false }));
		}
	};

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
};
