export {};
const el = (id: string) => document.getElementById(id)!;
const title = document.querySelector("#stage h3")!.lastChild!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-stream]")];
const input = document.querySelector<HTMLInputElement>("#link")!;
const caption = document.querySelector<HTMLOutputElement>("#caption")!;
const preset = document.querySelector<HTMLElement>("#preset")!;
const creator = document.querySelector("#creator")!;
let current = 0;
const syncRail = () => {
	buttons.forEach(
		(button, index) =>
			(button.hidden = index === current || (page === "streamers" && channels[index].hidden)),
	);
	const single = buttons.every((button) => button.hidden);
	el("next").toggleAttribute("disabled", single);
	el("rail").hidden = single;
};
const showStream = (index: number) => {
	current = index;
	const button = buttons[index];
	syncRail();
	document.querySelector<HTMLImageElement>("#featured")!.src = button.querySelector("img")!.src;
	document.querySelector("#name")!.textContent = button.dataset.stream!;
	document.querySelector("#details")!.textContent =
		button.dataset.viewers + " watching · " + button.dataset.title;
	caption.hidden = true;
	title.textContent = "Trending live now";
	creator.textContent = "No streamer";
	if (input.value.startsWith("Sample stream · ")) input.value = "";
};
buttons.forEach((button, index) =>
	button.addEventListener("click", () => {
		const focused = button.matches(":focus-visible");
		showStream(index);
		if (focused) document.querySelector<HTMLButtonElement>("#next")!.focus();
	}),
);
document.querySelector("#next")!.addEventListener("click", () => {
	const next = buttons.findIndex((button, i) => i > current && !button.hidden);
	const index = next >= 0 ? next : buttons.findIndex((button) => !button.hidden);
	if (index >= 0) showStream(index);
});
const selectStream = () => {
	const name = buttons[current].dataset.stream!;
	creator.textContent = name;
	input.value = "Sample stream · " + name;
};
for (const id of ["sample", "select"])
	document.getElementById(id)!.addEventListener("click", () => {
		if (page === "streamers") openPage("home");
		selectStream();
	});
const preview = () => {
	title.textContent = "Sample clip · " + buttons[current].dataset.stream;

	caption.hidden = false;
	caption.textContent = buttons[current].dataset.title!;
	caption.dataset.preset = preset.textContent ?? "Bounce";
	const sample = presets.find((item) => item.dataset.style === preset.textContent);
	const look = sample?.querySelector("b")?.style;
	caption.style.top = look?.top ?? "84%";
	caption.style.background = look?.background ?? "";
	caption.style.textTransform = look?.textTransform ?? "";
	caption.style.color = sample?.dataset.color ?? preset.dataset.color ?? "";
	caption.style.fontSize = look ? Math.round(parseFloat(look.fontSize) * 1.55) + "px" : "";
	if (
		!document.body.classList.contains("still") &&
		!matchMedia("(prefers-reduced-motion: reduce)").matches
	)
		caption.animate(
			[
				{ transform: "scale(.8)", opacity: 0 },
				{ transform: "scale(1.06)" },
				{ transform: "scale(1)", opacity: 1 },
			],
			{ duration: 350 },
		);
};
document.querySelector("#style")!.addEventListener("click", () => {
	delete preset.dataset.color;
	preset.textContent = preset.textContent === "Bounce" ? "Pop" : "Bounce";
	preview();
});
const make = () => {
	if (page !== "home") openPage("home");
	if (!input.value.trim()) selectStream();
	preview();
	window.frameElement?.scrollIntoView({
		block: "center",
		behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
	});
};
document.querySelector("#make")!.addEventListener("click", make);
document.querySelector("#play")!.addEventListener("click", make);
input.addEventListener("keydown", (event) => {
	if (event.key === "Enter") make();
});

const search = document.querySelector<HTMLInputElement>("#search")!;
const nav = [...document.querySelectorAll<HTMLButtonElement>("[data-page]")];
const results = [...document.querySelectorAll<HTMLButtonElement>("[data-result]")];
const highlight = document.querySelector<HTMLElement>("nav > span")!;
const pageHistory = ["home"];
let cursor = 0;
let page = "home";
const openPage = (next: string, record = true) => {
	if (record && next !== "results" && pageHistory[cursor] !== next) {
		pageHistory.splice(++cursor, pageHistory.length, next);
	}
	el("prev").toggleAttribute("disabled", cursor === 0);
	el("forward").toggleAttribute("disabled", cursor === pageHistory.length - 1);
	if (next !== "results") search.value = "";
	for (const item of nav) {
		if (item.dataset.page === next) item.setAttribute("aria-current", "page");
		else item.removeAttribute("aria-current");
	}
	const active = nav.find((item) => item.dataset.page === next);
	highlight.style.opacity = active ? "1" : "0";
	if (active) highlight.style.translate = "0 " + (active.offsetTop - nav[0].offsetTop) + "px";
	if (page === next) return;
	el(page).hidden = true;
	el(next).hidden = false;
	page = next;
	if (page === "streamers" && channels[current].hidden) filterStreams();
	syncRail();
	el(next === "videos" ? "video-composer" : "home-composer").append(el("composer"));
	el(next === "streamers" ? "stream-stage" : "home-stage").append(el("stage"));
	document.querySelector("main")!.scrollTop = 0;
};
openPage("home");
for (const item of nav) item.addEventListener("click", () => openPage(item.dataset.page!));
el("prev").onclick = () => openPage(pageHistory[--cursor], false);
el("forward").onclick = () => openPage(pageHistory[++cursor], false);
el("collapse").onclick = () => document.querySelector("aside")!.toggleAttribute("data-collapsed");
el("motion").onchange = () =>
	document.body.classList.toggle(
		"still",
		!document.querySelector<HTMLInputElement>("#motion")!.checked,
	);
search.oninput = () => {
	const query = search.value.trim().toLowerCase();
	openPage(query ? "results" : "home");
	for (const row of results) row.hidden = !row.textContent.toLowerCase().includes(query);
	el("empty").hidden = results.some((row) => !row.hidden);
};
el("back").onclick = () => openPage("home");
el("pick").onclick = () => openPage("streamers");
const choose = (index: number, play = false) => {
	openPage("home");
	showStream(index);
	selectStream();
	if (play) make();
	else input.focus({ preventScroll: true });
};
for (const row of results) row.onclick = () => choose(Number(row.dataset.result));
for (const tile of document.querySelectorAll<HTMLButtonElement>("[data-clip]"))
	tile.onclick = () => choose(Number(tile.dataset.clip), true);
for (const tab of document.querySelectorAll<HTMLButtonElement>("[data-tab]"))
	tab.onclick = () => {
		const screen = tab.closest<HTMLElement>("[data-screen]")!;
		const mine = tab.dataset.tab === "mine";
		for (const peer of screen.querySelectorAll("[data-tab]"))
			peer.setAttribute("aria-pressed", String(peer === tab));
		screen.querySelector<HTMLElement>("[data-find]")!.hidden = mine;
		screen.querySelector<HTMLElement>("[data-mine]")?.toggleAttribute("hidden", !mine);
		screen.dataset.saved = String(mine);
		if (screen.id === "campaigns") filterOffers();
	};
const streamSearch = document.querySelector<HTMLInputElement>("#find-stream")!;
const channels = [...document.querySelectorAll<HTMLButtonElement>("[data-channel]")];
const kinds = document.querySelectorAll<HTMLButtonElement>("[data-kind]");
const filterStreams = () => {
	const gaming =
		document.querySelector('[data-kind="gaming"]')!.getAttribute("aria-pressed") === "true";
	const query = streamSearch.value.toLowerCase().trim();
	for (const channel of channels)
		channel.hidden =
			(gaming && !channel.textContent.includes("gaming")) ||
			!channel.textContent.toLowerCase().includes(query);
	const first = channels.find((channel) => !channel.hidden);
	el("no-stream").hidden = Boolean(first);
	el("stream-stage").hidden = !first;
	if (first) showStream(Number(first.dataset.channel));
	el("refresh").toggleAttribute(
		"disabled",
		channels.filter((channel) => !channel.hidden).length < 2,
	);
};
for (const kind of kinds)
	kind.onclick = () => {
		for (const peer of kinds) peer.setAttribute("aria-pressed", String(kind === peer));
		filterStreams();
	};
streamSearch.oninput = filterStreams;
for (const channel of channels) channel.onclick = () => choose(Number(channel.dataset.channel));
el("refresh").onclick = () => el("next").click();
const offers = [...document.querySelectorAll<HTMLElement>("#offers > div")];
const campaignSearch = document.querySelector<HTMLInputElement>("#find-campaign")!;
const sort = document.querySelector<HTMLSelectElement>("#sort")!;
const filterOffers = () => {
	const mine = el("campaigns").dataset.saved === "true";
	const key = sort.selectedIndex === 1 ? "rate" : "left";
	for (const card of offers) {
		card.hidden = mine
			? !card.querySelector('[data-add][aria-pressed="true"]')
			: !card.textContent.toLowerCase().includes(campaignSearch.value.toLowerCase().trim());
		card.style.order = sort.selectedIndex ? "-" + card.dataset[key] : "";
	}
	el("no-campaign").hidden = offers.some((card) => !card.hidden);
};
campaignSearch.oninput = filterOffers;
sort.onchange = filterOffers;
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-add]"))
	button.onclick = () => {
		const added = button.getAttribute("aria-pressed") !== "true";
		button.setAttribute("aria-pressed", String(added));
		button.querySelector("span")!.textContent = added ? "Added" : "Add";
		filterOffers();
	};
const presets = [...document.querySelectorAll<HTMLButtonElement>("[data-style]")];
for (const style of presets)
	style.onclick = () => {
		openPage("home");
		preset.textContent = style.dataset.style!;
		make();
	};
const defaults = document.querySelectorAll<HTMLButtonElement>("[data-default]");
for (const button of defaults)
	button.onclick = () => {
		preset.textContent = button.dataset.default!;
		for (const other of defaults) {
			other.setAttribute("aria-pressed", String(button === other));
			other.textContent = button === other ? "✓ Default" : "Make default";
		}
	};
let videoIndex = 0;
el("change-video").onclick = () => {
	videoIndex = (videoIndex + 1) % buttons.length;
	for (const style of presets)
		style.querySelector("img")!.src = buttons[videoIndex].querySelector("img")!.src;
};
const editor = document.querySelector<HTMLFormElement>("#style-editor")!;
editor.onsubmit = (event) => {
	event.preventDefault();
	const values = new FormData(editor);
	editor.hidePopover();
	preset.textContent = String(values.get("title"));
	preset.dataset.color = String(values.get("color"));
	make();
};

/* An iframe keeps its wheel events, so pass on the ones the demo can't use itself. Otherwise the
   page's smooth scroll (Lenis, in Layout.astro) would stop working while the pointer is over it. */
const canScroll = (target: EventTarget | null, deltaY: number) => {
	for (let node = target instanceof Element ? target : null; node; node = node.parentElement) {
		if (!/auto|scroll/.test(getComputedStyle(node).overflowY)) continue;
		const room =
			deltaY < 0 ? node.scrollTop : node.scrollHeight - node.clientHeight - node.scrollTop;
		if (room > 1) return true;
	}
	return false;
};
const handleWheel = (event: WheelEvent) => {
	if (event.ctrlKey || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	if (canScroll(event.target, event.deltaY)) return;
	event.preventDefault();
	const { deltaX, deltaY, deltaMode, shiftKey } = event;
	parent.dispatchEvent(
		new WheelEvent("wheel", { deltaX, deltaY, deltaMode, shiftKey, cancelable: true }),
	);
};
if (parent !== window) addEventListener("wheel", handleWheel, { passive: false });
