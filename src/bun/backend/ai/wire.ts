export interface GenerateOptions {
	signal?: AbortSignal;
	jobId?: string;
	live?: boolean;
	images?: { data: string; mime: string }[];
	audio?: { data: string; mime: string };
	thinking?: string;
	temperature?: number;
}
export type WireRequest = (
	path: string,
	body: unknown,
	signal?: AbortSignal,
	method?: string,
) => Promise<Record<string, unknown>>;
export type WireCall = (
	request: WireRequest,
	model: string,
	prompt: string,
	wrapped: string,
	jsonSchema: unknown,
	options: GenerateOptions,
) => Promise<{ text: string; input: number; output: number }>;
