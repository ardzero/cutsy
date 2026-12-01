// Adapted from reference creators.py. Copyright (c) 2026 reference contributors. MIT.
function printable(character: string): boolean {
	return character === " " || !/[\p{C}\p{Z}]/u.test(character);
}
export function cleanHook(value: string): string {
	const text = [...value]
		.map((character) => (printable(character) ? character : " "))
		.join("");
	return [...text.trim().replace(/\s+/gu, " ")].slice(0, 60).join("");
}
export function cleanDescription(value: string): string {
	const lines = value
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((line) =>
			[...line]
				.map((character) =>
					printable(character) || character === "\t" ? character : " ",
				)
				.join("")
				.trimEnd(),
		);
	return [...lines.join("\n").trim()].slice(0, 2000).join("");
}
