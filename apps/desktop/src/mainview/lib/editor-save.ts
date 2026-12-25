import type { ExitReason } from "../../shared/rpc";

// Quit and an automatic update may overlap. Only the last cancellation restores editing.
const holds = new Set<ExitReason>();
let saveEditor: (() => Promise<void>) | undefined;
export const registerEditor = (save: () => Promise<void>) => {
	saveEditor = save;
	return () => {
		if (saveEditor === save) saveEditor = undefined;
	};
};
export const editingPaused = () => holds.size > 0;
export const resumeEditor = (reason: ExitReason) => {
	holds.delete(reason);
	document.body.inert = editingPaused();
};
export const flushEditor = async ({
	reason,
	deadline,
}: {
	reason: ExitReason;
	deadline: number;
}) => {
	if (Date.now() >= deadline) return false;
	holds.add(reason);
	// Freeze synchronously, before taking the pending fields out of the save queue.
	document.body.inert = true;
	await saveEditor?.();
	return true;
};
