export class AIError extends Error {
	constructor(
		message: string,
		readonly status = 0,
		readonly wait?: number,
		readonly daily = false,
	) {
		super(message);
	}
}
export function retryDelay(error: unknown, attempt: number, live = false): number | null {
	if (!(error instanceof AIError) || attempt >= 2 || error.daily) return null;
	if (error.status === 429 || error.status >= 500)
		return (
			Math.min(
				error.wait ?? (error.status === 429 ? [20, 40][attempt] : [5, 10][attempt])!,
				live ? 15 : 60,
			) * 1000
		);
	return null;
}

export function abortableDelay(
	milliseconds: number,
	signal?: AbortSignal,
): Promise<void> {
	signal?.throwIfAborted();
	return new Promise((resolve, reject) => {
		const finish = () => {
			signal?.removeEventListener("abort", abort);
			resolve();
		};
		const timer = setTimeout(finish, milliseconds);
		const abort = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", abort);
			reject(signal?.reason);
		};
		signal?.addEventListener("abort", abort, { once: true });
	});
}
