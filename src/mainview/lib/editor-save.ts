// The native menu and automatic updater can exit without closing the modal.
let saveEditor: (() => Promise<void>) | undefined;
export const registerEditor = (save: () => Promise<void>) => {
	saveEditor = save;
	return () => {
		if (saveEditor === save) saveEditor = undefined;
	};
};
export const flushEditor = async () => {
	await saveEditor?.();
	return true;
};
