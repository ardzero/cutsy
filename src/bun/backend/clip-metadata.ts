import { dirname, join, relative, isAbsolute } from "node:path";
import { existsSync, realpathSync, writeFileSync, renameSync, rmSync } from "node:fs";
import type { Clip } from "../../shared/model";
export const writeClipMetadata = (root: string, clip: Clip) => {
	if (!clip.file || !existsSync(clip.file)) return;
	const file = realpathSync(clip.file),
		rel = relative(realpathSync(root), file);
	if (rel.startsWith("..") || isAbsolute(rel)) return;
	const side = join(dirname(file), `${clip.id}.json`),
		temp = `${side}.${crypto.randomUUID()}.tmp`;
	try {
		writeFileSync(
			temp,
			JSON.stringify(
				{
					title: clip.title,
					description: clip.description,
					hashtags: clip.hashtags,
					hook: clip.hook,
					start: clip.start,
					end: clip.end,
					score: clip.score,
				},
				null,
				1,
			),
		);
		renameSync(temp, side);
	} finally {
		rmSync(temp, { force: true });
	}
};
