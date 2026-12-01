export function formatPrompt(
	template: string,
	values: Record<string, string | number>,
): string {
	return template.replace(
		/\{(\w+)(?::\.(\d+)f)?\}/g,
		(_, key: string, precision?: string) => {
			const value = values[key] ?? "";
			return precision === undefined
				? String(value)
				: Number(value).toFixed(Number(precision));
		},
	);
}
