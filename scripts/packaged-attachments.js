const wait = async (predicate) => {
	for (let attempt = 0; attempt < 100; attempt++) {
		if (predicate()) return;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	throw new Error("UI assertion timed out");
};
const button = (text) =>
	[...document.querySelectorAll("button")].find(
		(node) => node.textContent.trim() === text,
	);
button("Upload").click();
await wait(() => document.querySelector('[aria-label="Remove fixture.mp4"]'));
document.querySelector('[aria-label="Remove fixture.mp4"]').click();
await wait(() => !document.querySelector('[aria-label="Remove fixture.mp4"]'));
const input = document.querySelector('input[aria-label="Video link"]');
Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
	input,
	"https://youtu.be/abcdefghijk",
);
input.dispatchEvent(new Event("input", { bubbles: true }));
await wait(() =>
	document.querySelector('[aria-label="Remove https://youtu.be/abcdefghijk"]'),
);
document.querySelector('[aria-label="Remove https://youtu.be/abcdefghijk"]').click();
await wait(
	() => !document.querySelector('[aria-label="Remove https://youtu.be/abcdefghijk"]'),
);
button("Cancel").click();
await wait(() => button("Retry"));
if (button("Retry").disabled) throw new Error("Acknowledged cancellation cannot retry");
button("Retry").click();
await wait(() => button("Cancel"));
const subtitle = document.querySelector("#subtitle").textContent;
const hour = new Date().getHours();
const greeting =
	hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
if (!subtitle.startsWith(greeting)) throw new Error("Greeting differs from reference");
button("Styles").click();
await wait(() => button("New style"));
button("New style").click();
await wait(() => document.querySelector('input[value="New style"]'));
button("Save changes").click();
await wait(() => button("Edit style"));
return {
	fileAddedAndRemoved: true,
	linkAddedAndRemoved: true,
	cancelledAndRetried: true,
	styleCreated: true,
	subtitle,
};
