import type { Clip, Job } from "../../../shared/model";
import type { Tools } from "../tools";
export const shows = (clip: Clip) => ({
	captions: clip.style.captions !== false && clip.style.look?.cap.show !== false,
	heading: clip.style.hook !== false && clip.style.look?.hook.show !== false,
});
export const speechLanguage = (job: Job, tools: Tools) => {
	const spoken = String(job.checkpoint.spokenLanguage ?? "")
		.toLowerCase()
		.split("-")[0]!;
	if (["en", "ar"].includes(spoken)) {
		try {
			tools.path(`speech-${spoken}`);
			return spoken;
		} catch {
			/* Use the configured installed model below. */
		}
	}
	return ["en", "ar"].includes(job.options.language) ? job.options.language : "en";
};
