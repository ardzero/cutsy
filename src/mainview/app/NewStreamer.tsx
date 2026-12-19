import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ProfilePreview } from "../../shared/profiles";
import { api } from "../lib/api";
import { invalidateResources } from "../lib/resource";
import {
	errorText,
	navigate,
	refreshSnapshot,
	setShell,
	toast,
	useShell,
} from "../lib/store";
import { Modal } from "../ui/dialog";
import { Avatar, Button, FieldRow, Skeleton, TextInput } from "../ui/kit";
import { useRemoteImage } from "./remote";

type Preview =
	| { state: "idle" }
	| { state: "busy" }
	| { state: "bad"; text: string }
	| { state: "ok"; profile: ProfilePreview };

const PREVIEW_DELAY = 400;

const PreviewRow = ({ profile }: { profile: ProfilePreview }) => {
	const src = useRemoteImage(profile.pic);
	return (
		<div className="flex items-center gap-3 rounded-xl border border-line p-3">
			<Avatar name={profile.name} src={src} className="size-10 text-sm" />
			<div className="grid min-w-0">
				<b className="truncate text-[13px] font-semibold">{profile.name}</b>
				<span className="text-xs text-dim">
					{[profile.platform, profile.followers].filter(Boolean).join(", ")}
				</span>
			</div>
		</div>
	);
};

const NewStreamerForm = () => {
	const [channel, setChannel] = useState("");
	const [name, setName] = useState("");
	const [preview, setPreview] = useState<Preview>({ state: "idle" });
	const [busy, setBusy] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const sequence = useRef(0);
	const autoName = useRef("");
	const handleClose = () => setShell({ newStreamer: false });
	const handleChannel = (event: ChangeEvent<HTMLInputElement>) => {
		const value = event.target.value;
		setChannel(value);
		clearTimeout(timer.current);
		const current = ++sequence.current;
		if (!value.trim()) return setPreview({ state: "idle" });
		setPreview({ state: "busy" });
		timer.current = setTimeout(async () => {
			try {
				const profile = (await api.profile({
					action: "preview",
					channel: value.trim(),
				})) as ProfilePreview;
				if (current !== sequence.current) return;
				setPreview({ state: "ok", profile });
				setName((previous) => {
					if (previous.trim() && previous !== autoName.current) return previous;
					autoName.current = profile.name;
					return profile.name;
				});
			} catch (error) {
				if (current === sequence.current)
					setPreview({ state: "bad", text: errorText(error) });
			}
		}, PREVIEW_DELAY);
	};
	const handleSubmit = async (event: FormEvent) => {
		event.preventDefault();
		setBusy(true);
		try {
			const creator = (await api.creator({
				action: "create",
				data: { name: name.trim(), channel: channel.trim() },
			})) as { id: string; channel?: string };
			await refreshSnapshot();
			invalidateResources("snapshot:");
			handleClose();
			navigate({
				view: "creator",
				id: creator.id,
				tab: creator.channel ? "clips" : "setup",
			});
			toast("Workspace created", "ok");
		} catch (error) {
			toast(errorText(error), "error");
		}
		setBusy(false);
	};
	return (
		<form onSubmit={handleSubmit} className="grid gap-4">
			<FieldRow label="Channel link" htmlFor="new-streamer-channel">
				<TextInput
					id="new-streamer-channel"
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- focuses primary input when modal opens
					autoFocus
					value={channel}
					onChange={handleChannel}
					placeholder="youtube.com/@name, twitch.tv/name or kick.com/name"
				/>
			</FieldRow>
			{preview.state === "busy" && <Skeleton className="h-16" />}
			{preview.state === "bad" && (
				<p className="rounded-xl border border-line p-3 text-[13px] text-bad">
					{preview.text}
				</p>
			)}
			{preview.state === "ok" && <PreviewRow profile={preview.profile} />}
			<FieldRow label="Name" htmlFor="new-streamer-name">
				<TextInput
					id="new-streamer-name"
					required
					value={name}
					onChange={(event) => setName(event.target.value)}
					placeholder="Filled in from the channel, or type one"
				/>
			</FieldRow>
			<div className="-mx-6 -mb-5 flex justify-end gap-2 border-t border-line px-6 py-3.5">
				<Button type="button" onClick={handleClose}>
					Cancel
				</Button>
				<Button type="submit" variant="primary" disabled={busy || !name.trim()}>
					Create workspace
				</Button>
			</div>
		</form>
	);
};

export const NewStreamerDialog = () => {
	const { newStreamer } = useShell();
	if (!newStreamer) return null;
	return (
		<Modal
			open
			onOpenChange={(open) => !open && setShell({ newStreamer: false })}
			title="New streamer"
			size="sm"
		>
			<NewStreamerForm />
		</Modal>
	);
};
