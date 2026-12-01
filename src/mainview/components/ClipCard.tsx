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
export function ClipCard({ clip, onOpen }: { clip: Clip; onOpen: () => void }) {
	const [url, setUrl] = useState("");
	useEffect(() => {
		if (clip.file) void api.mediaUrl(clip.id).then(setUrl);
	}, [clip.id, clip.file]);
	return (
		<article className="clip">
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
				<span className="badge l">{formatDuration(clip.end - clip.start)}</span>
				<span className="badge r">{clip.score}</span>
			</Button>
			<div className="clip-body">
				<p className="hook">{clip.hook}</p>
				<p className="ttl2">{clip.title}</p>
				<p className="sub">{clip.state === "succeeded" ? "Ready" : clip.state}</p>
				<div className="clip-foot">
					<Button className="btn sm" onClick={onOpen}>
						<LibraryIcon name="sliders" />
						Edit
					</Button>
					<Button
						className="btn sm"
						disabled={!clip.file}
						onClick={() => void api.action({ type: "exportClip", id: clip.id })}
					>
						<LibraryIcon name="down" />
						Download
					</Button>
				</div>
			</div>
		</article>
	);
}
