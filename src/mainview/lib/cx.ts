type ClassValue = string | false | null | undefined | Record<string, boolean | undefined>;

/* Joins class names; objects add each key whose value is true. */
export const cx = (...values: ClassValue[]): string =>
	values
		.flatMap((value) => {
			if (!value) return [];
			if (typeof value === "string") return [value];
			return Object.entries(value)
				.filter(([, on]) => on)
				.map(([name]) => name);
		})
		.join(" ");
