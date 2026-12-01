const wait = async (fn) => {
	for (let i = 0; i < 200; i++) {
		if (fn()) return;
		await new Promise((r) => setTimeout(r, 100));
	}
	throw new Error("Styles check timed out");
};
[...document.querySelectorAll("button")]
	.find((b) => b.textContent.trim() === "Styles")
	?.click();
await wait(() => document.querySelector('[aria-label="Styles"]'));
await wait(() => document.querySelector("video")?.readyState >= 2);
const errors = [...document.querySelectorAll('[role="alert"]')].map((n) => n.textContent);
if (errors.length) throw new Error(errors.join("\n"));
return {
	videos: document.querySelectorAll("video").length,
	ready: document.querySelector("video").readyState,
	errors,
};
