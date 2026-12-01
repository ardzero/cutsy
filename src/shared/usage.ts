export interface UsageStatus {
	ready: boolean;
	provider: string;
	model: string;
	problem: string;
}
export interface UsageBrief extends UsageStatus {
	today_calls: number;
	today_tokens: number;
}
