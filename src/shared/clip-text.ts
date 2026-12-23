const printable = (character: string) =>
	character === " " || !/[\p{C}\p{Z}]/u.test(character);

export const cleanHook = (value: string) => {
	const text = [...value].map((ch) => (printable(ch) ? ch : " ")).join("");
	return [...text.trim().replace(/\s+/gu, " ")].slice(0, 60).join("");
};

export const cleanDescription = (value: string) => {
	const lines = value
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((line) =>
			[...line]
				.map((ch) => (printable(ch) || ch === "\t" ? ch : " "))
				.join("")
				.trimEnd(),
		);
	return [...lines.join("\n").trim()].slice(0, 2000).join("");
};
