// User-facing process errors omit machine paths and downloader developer notes.
export const friendly = (error: unknown, limit = 600): string => {
	const message = error instanceof Error ? error.message : String(error);
	if (/no video formats found/i.test(message))
		return "The site didn't hand over this video's picture and sound. If it's a live stream that has only just started or ended, try again in a few minutes.".slice(
			-limit,
		);
	const cleaned =
		message
			.replace(/[;.]?\s*please report this issue on[\s\S]*/i, "")
			.replace(/^\s*ERROR:\s*(?:\[[^\]]*\]\s*(?:[\w-]+:\s*)?)?/, "")
			.trim() || message;
	return cleaned
		.slice(-limit)
		.replace(/(?:[A-Za-z]:)?[\\/][^\s'"<>]*[\\/][^\s'"<>]+/g, "[file]");
};
