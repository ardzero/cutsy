import { NotLive } from "./resolve";

export interface RecoveryDependencies {
	wait(milliseconds: number, signal: AbortSignal): Promise<void>;
	resolve(): Promise<void>;
	/** Deleted creators or a competing recording must not create another recorder. */
	allowed(): boolean;
	resume(): Promise<boolean>;
	finish(): Promise<void>;
	fresh(): Promise<void>;
}

/** Restart recovery: six bounded rounds, with the same initial and retry delays as the reference. */
export const recoverRecording = async (
	dependencies: RecoveryDependencies,
	signal: AbortSignal,
): Promise<"resumed" | "fresh" | "finished"> => {
	await dependencies.wait(5000, signal);
	let finished = false;
	const finish = async () => {
		if (finished) return;
		await dependencies.finish();
		finished = true;
	};
	for (let attempt = 0; attempt < 6; attempt++) {
		signal.throwIfAborted();
		if (!dependencies.allowed()) {
			await finish();
			return "finished";
		}
		try {
			await dependencies.resolve();
			signal.throwIfAborted();
			if (!finished && (await dependencies.resume())) return "resumed";
			await finish();
			signal.throwIfAborted();
			await dependencies.fresh();
			return "fresh";
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof NotLive) {
				await finish();
				return "finished";
			}
		}
		// The final failed round also waits before declaring recovery exhausted.
		await dependencies.wait(30000, signal);
	}
	await finish();
	return "finished";
};
