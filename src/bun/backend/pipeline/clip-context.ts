import type { Store } from "../store";
import type { Tools } from "../tools";
import type { AIClient } from "../ai";
import type { Media } from "../media";
import type { Speech } from "../speech";
import type { Renderer } from "../render";
import type { TranscriptSource } from "./transcript";
import type { WordTiming } from "../ai/timing";
import type { Job, Clip, Word } from "../../../shared/model";
export interface ClipStageContext {
	store: Store;
	tools: Tools;
	ai: AIClient;
	media: Media;
	speech: Speech;
	renderer: Renderer;
	transcripts: TranscriptSource;
	timing: WordTiming;
	hearClip(
		job: Job,
		clip: Clip,
		source: string,
		folder: string,
		words: Word[],
		signal: AbortSignal,
	): Promise<boolean>;
}
