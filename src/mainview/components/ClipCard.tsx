import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { useEffect, useState } from "react";
import { Button, formatDuration } from "./controls";
import { LibraryIcon } from "./LibraryIcon";
import { Icon } from "./Icon";
import { api } from "../lib/api";
import type { Clip } from "../../shared/model";
export function Thumbnail({
	jobId,
	className = "",
}: {
	jobId: string;
	className?: string;
}) {
	const [url, setUrl] = useState("");
	useEffect(() => {
		let alive = true;
		void api.thumbnailUrl(jobId).then((url) => {
			if (alive) setUrl(url);
		});
		return () => {
			alive = false;
		};
	}, [jobId]);
	return url ? (
		<img src={url} alt="" className={className} loading="lazy" />
	) : (
		<span className={className}>
			<Icon name="video" />
		</span>
	);
}
export function ClipCard({
	clip,
	onOpen,
	selected = false,
	onSelect,
	onDelete,
}: {
	clip: Clip;
	onOpen: () => void;
	selected?: boolean;
	onSelect?: (checked: boolean) => void;
	onDelete?: () => void;
}) {
	const [url, setUrl] = useState("");
	useEffect(() => {
		if (clip.file) void api.mediaUrl(clip.id).then(setUrl);
	}, [clip.id, clip.file]);
	return (
		<article className={`clip ${selected ? "picked" : ""}`}>
			<Button className="shot" aria-label={`Preview ${clip.title}`} onClick={onOpen}>
				{url ? (
					<video
						src={`${url}#t=0.1`}
						preload="metadata"
						muted
						playsInline
						aria-hidden="true"
					/>
				) : (
					<Thumbnail jobId={clip.jobId} />
				)}
				<span className="veil">
					<span>
						<LibraryIcon name="play" />
					</span>
				</span>
				<span className="badge l">Score {clip.score}</span>
				<span className="badge r">{formatDuration(clip.end - clip.start)}</span>
			</Button>
			<div className="clip-body">
				<p className="ttl2">{clip.title}</p>
				<p className="sub">{clip.state === "succeeded" ? "Ready" : clip.state}</p>
				<div className="clip-foot">
					{onSelect && (
						<Checkbox
							aria-label="Select this clip"
							checked={selected}
							onCheckedChange={(checked) => onSelect(checked === true)}
						>
							<CheckboxIndicator>
								<LibraryIcon name="check" />
							</CheckboxIndicator>
						</Checkbox>
					)}
					<Button
						className="btn sm icon ghost"
						aria-label="Download"
						title="Download"
						disabled={!clip.file}
						onClick={() => void api.action({ type: "exportClip", id: clip.id })}
					>
						<LibraryIcon name="down" />
					</Button>
					<Button
						className="btn sm icon ghost"
						aria-label="Copy post text"
						title="Copy post text"
						onClick={() =>
							void navigator.clipboard.writeText(
								[clip.title, clip.description, clip.hashtags.join(" ")]
									.filter(Boolean)
									.join("\n\n"),
							)
						}
					>
						<LibraryIcon name="copy" />
					</Button>
					{onDelete && (
						<Button
							className="btn sm icon ghost"
							aria-label="Delete this clip"
							title="Delete this clip"
							onClick={onDelete}
						>
							<LibraryIcon name="trash" />
						</Button>
					)}
					<span className="grow" />
					<Button
						className="btn sm primary"
						disabled
						title="Posting is not implemented yet"
					>
						<LibraryIcon name="send" />
						Post
					</Button>
				</div>
			</div>
		</article>
	);
}
