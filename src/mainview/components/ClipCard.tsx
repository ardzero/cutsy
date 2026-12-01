import { useEffect, useState } from "react";
import { Button, formatDuration } from "./controls";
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
		<Button className="clip-card" onClick={onOpen}>
			<div className="clip-poster">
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
				<span className="play-symbol">
					<Icon name="play" size={28} />
				</span>
				<span className="clip-duration">{formatDuration(clip.end - clip.start)}</span>
			</div>
			<div className="clip-meta">
				<strong>{clip.title}</strong>
				<div>
					<span>{clip.state === "succeeded" ? "Ready to export" : clip.state}</span>
					<span>{clip.score}/100</span>
				</div>
			</div>
		</Button>
	);
}
