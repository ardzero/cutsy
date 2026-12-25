import { queryClient } from "../../src/mainview/lib/resource";
import { test, expect, vi } from "vitest";
import {
	createEvent,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
	optionsSchema,
	pickSchema,
	styleSchema,
	type Snapshot,
} from "../../src/shared/model";
const mocks = vi.hoisted(() => ({
	snapshot: vi.fn(),
	jobs: vi.fn(),
	creator: vi.fn(async () => []),
	templateCatalog: vi.fn(async () => undefined),
	action: vi.fn(),
	mediaUrl: vi.fn(async () => ""),
	thumbnailUrl: vi.fn(async () => ""),
	maintenance: vi.fn(),
}));
vi.mock("../../src/mainview/lib/api", () => ({
	api: { ...mocks, ready: vi.fn(async () => {}), onChanged: () => () => {} },
}));
import { App } from "../../src/mainview/App";
import { WindowStrip } from "../../src/mainview/app/WindowControls";
import { UpdateButton } from "../../src/mainview/app/UpdateButton";
import { Settings, Tools } from "../../src/mainview/screens/Settings";
import { flushEditor, resumeEditor } from "../../src/mainview/lib/editor-save";
import {
	navigate,
	openClip,
	refreshSnapshot,
	useOpenClip,
} from "../../src/mainview/lib/store";
import { ClipDialog } from "../../src/mainview/screens/clip/ClipDialog";
import { ClipTile } from "../../src/mainview/screens/jobs/ClipTile";
import { JobList } from "../../src/mainview/screens/jobs/JobList";
import { SetupTab } from "../../src/mainview/screens/creator/SetupTab";
import { dropResource } from "../../src/mainview/lib/resource";
import { BUILTIN_TEMPLATES } from "../../src/shared/templates";
import { AskHost } from "../../src/mainview/ui/dialog";
const data: Snapshot = {
	jobs: [],
	clips: [],
	settings: { setupDone: true },
	tools: {},
	installs: {},
	storage: { path: "/fixture", free: 1000, total: 2000 },
	ai: {
		provider: "custom",
		models: ["fixture"],
		baseUrl: "http://localhost:1234/v1",
		hasKey: false,
	},
};
const setup = () => {
	const state = structuredClone(data);
	mocks.snapshot.mockImplementation(async () => structuredClone(state));
	mocks.action.mockImplementation(async (action) => {
		if (action.type === "saveSettings") Object.assign(state.settings, action.settings);
		return undefined;
	});
	render(<App />);
};
test("sidebar button and Glassrune shortcuts collapse and restore with focus", async () => {
	setup();
	const toggle = await screen.findByRole("button", { name: "Collapse sidebar" });
	await userEvent.hover(toggle);
	expect((await screen.findByRole("tooltip")).textContent).toMatch(/Collapse sidebar.*B/);
	await userEvent.click(toggle);
	await waitFor(() =>
		expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy(),
	);
	expect(document.activeElement).toBe(toggle);
	expect(mocks.action).toHaveBeenCalledWith({
		type: "saveSettings",
		settings: { sidebarCollapsed: true },
	});
	fireEvent.keyDown(window, { key: "b", metaKey: true });
	await waitFor(() =>
		expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeTruthy(),
	);
});
test("the open sidebar resizes within its limits, saves its width and resets", async () => {
	setup();
	const edge = await screen.findByRole("separator", { name: "Resize sidebar" });
	const width = () => Number(edge.getAttribute("aria-valuenow"));
	const saved = (sidebarWidth: number) =>
		expect(mocks.action).toHaveBeenLastCalledWith({
			type: "saveSettings",
			settings: { sidebarWidth },
		});
	edge.setPointerCapture = vi.fn();
	const drag = (by: number) => {
		fireEvent.pointerDown(edge, { button: 0, clientX: 240 });
		fireEvent.pointerMove(edge, { clientX: 240 + by });
		fireEvent.lostPointerCapture(edge);
	};
	drag(40);
	expect(width()).toBe(280);
	saved(280);
	drag(500);
	expect(width()).toBe(360);
	fireEvent.keyDown(edge, { key: "ArrowLeft" });
	expect(width()).toBe(350);
	fireEvent.doubleClick(edge);
	expect(width()).toBe(240);
	saved(240);
});
test("palette and settings use Glassrune chords; plain keys do nothing", async () => {
	setup();
	await screen.findByRole("heading", { name: "Home" });
	fireEvent.keyDown(window, { key: "p" });
	expect(screen.queryByRole("dialog")).toBeNull();
	fireEvent.keyDown(window, { key: "p", metaKey: true });
	await screen.findByRole("dialog", { name: "Search Cutsy" });
	await waitFor(() =>
		expect(document.activeElement).toBe(
			screen.getByRole("combobox", { name: "Search Cutsy commands" }),
		),
	);
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	fireEvent.keyDown(window, { key: ",", metaKey: true });
	await screen.findByRole("heading", { name: "Speech models" });
});
test("⌘I returns to Home from any page", async () => {
	setup();
	fireEvent.keyDown(window, { key: ",", metaKey: true });
	await screen.findByRole("heading", { name: "Settings" });
	fireEvent.keyDown(window, { key: "i", metaKey: true });
	await screen.findByRole("heading", { name: "Home" });
});
test("swiping sideways goes back and forward between pages, but not behind a dialog", async () => {
	setup();
	fireEvent.keyDown(window, { key: "1", metaKey: true });
	fireEvent.keyDown(window, { key: "5", metaKey: true });
	const heading = await screen.findByRole("heading", { name: "Styles", level: 1 });
	// Swipes are told apart by the time between events, so the test keeps its own clock.
	let clock = 0;
	const swipe = (deltaX: number, deltaY = 0) => {
		clock += 1000;
		for (let i = 0; i < 6; i++) {
			const wheel = createEvent.wheel(heading, { deltaX, deltaY });
			Object.defineProperty(wheel, "timeStamp", { value: (clock += 10) });
			fireEvent(heading, wheel);
		}
	};
	const page = (name: string) => screen.queryByRole("heading", { name, level: 1 });
	swipe(-30, 60);
	swipe(-10);
	swipe(60);
	expect(page("Styles")).toBeTruthy();
	fireEvent.keyDown(window, { key: "p", metaKey: true });
	await screen.findByRole("dialog", { name: "Search Cutsy" });
	swipe(-60);
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(page("Styles")).toBeTruthy();
	// One long swipe goes back a single page.
	fireEvent.keyDown(window, { key: "4", metaKey: true });
	swipe(-200);
	expect(page("Styles")).toBeTruthy();
	swipe(-60);
	expect(page("Home")).toBeTruthy();
	swipe(60);
	expect(page("Styles")).toBeTruthy();
});

test("window buttons slide in at the top edge and leave with the pointer", async () => {
	render(<WindowStrip />);
	const strip = screen.getByRole("button", { name: "Close" }).closest(".peer")!;
	const shown = () => strip.hasAttribute("data-shown");
	fireEvent.pointerMove(window, { clientX: 500, clientY: 25 });
	expect(shown()).toBe(false);
	fireEvent.pointerMove(window, { clientX: 500, clientY: 4 });
	expect(shown()).toBe(true);
	fireEvent.pointerMove(window, { clientX: 500, clientY: 25 });
	expect(shown()).toBe(true);
	fireEvent.pointerMove(window, { clientX: 500, clientY: 200 });
	await waitFor(() => expect(shown()).toBe(false));
});

test("source grouped clip exposes preview, edit and download actions", async () => {
	const Active = () => <output>{useOpenClip()}</output>;
	render(
		<>
			<Active />
			<ClipTile
				selected={false}
				clip={{
					...pickSchema.parse({
						start: 0,
						end: 7,
						score: 80,
						title: "A full readable title",
						hook: "Watch this",
					}),
					id: "clip",
					jobId: "source",
					words: [],
					style: styleSchema.parse({}),
					state: "succeeded",
					error: null,
					revision: 1,
					renderedRevision: 1,
					file: "/fixture.mp4",
				}}
			/>
		</>,
	);
	await userEvent.click(
		screen.getByRole("button", { name: "Open clip: A full readable title" }),
	);
	expect(screen.getByText("clip")).toBeTruthy();
	await userEvent.click(screen.getByRole("button", { name: "Edit this clip" }));
	await userEvent.click(screen.getByRole("button", { name: "Download" }));
	expect(mocks.action).toHaveBeenCalledWith({ type: "exportClip", id: "clip" });
});

const clipFixture = () => {
	const state = structuredClone(data);
	state.jobs.push({
		id: "source",
		title: "Fixture source",
		source: "/fixture.mp4",
		kind: "file",
		state: "succeeded",
		stage: "Ready",
		progress: 100,
		options: optionsSchema.parse({ templateId: "b-clean" }),
		checkpoint: { duration: 8 },
		error: null,
		createdAt: 0,
		updatedAt: 0,
	});
	state.clips.push({
		...pickSchema.parse({
			start: 0,
			end: 7,
			score: 80,
			title: "Fixture clip",
			hook: "Watch",
		}),
		id: "clip",
		jobId: "source",
		words: [{ w: "heard", s: 1, e: 2 }],
		style: styleSchema.parse({}),
		state: "succeeded",
		error: null,
		revision: 1,
		renderedRevision: 1,
		file: "/fixture.mp4",
	});
	return state;
};
test("trim keeps the current look and submits corrected transcript words", async () => {
	mocks.snapshot.mockResolvedValue(clipFixture());
	await refreshSnapshot();
	openClip("clip");
	render(<ClipDialog />);
	await userEvent.click(screen.getByRole("button", { name: "End later" }));
	expect(screen.getByText("0:07.5")).toBeTruthy();
	fireEvent.change(screen.getByLabelText("Word 1"), { target: { value: "herd" } });
	await userEvent.click(screen.getByRole("button", { name: "Make again" }));
	expect(mocks.jobs).toHaveBeenCalledWith({
		type: "render",
		id: "clip",
		changes: { start: 0, end: 7.5, hook: "Watch", words: [{ w: "herd", s: 1, e: 2 }] },
	});
});
test("switching streamers excludes hidden clips from batch actions", async () => {
	openClip(null);
	const state = clipFixture();
	state.jobs[0]!.options.creatorId = "first";
	mocks.snapshot.mockResolvedValue(state);
	await refreshSnapshot();
	const { rerender } = render(<JobList creatorId="first" />);
	await userEvent.click(screen.getByRole("checkbox", { name: "Select this clip" }));
	expect(screen.getByRole("toolbar")).toBeTruthy();
	rerender(<JobList creatorId="second" />);
	expect(screen.queryByRole("toolbar")).toBeNull();
});
test("unticking a clip of a selected video keeps the other clips selected", async () => {
	openClip(null);
	const state = clipFixture();
	state.clips.push({ ...state.clips[0]!, id: "other", title: "Other clip" });
	mocks.snapshot.mockResolvedValue(state);
	await refreshSnapshot();
	render(<JobList />);
	const video = screen.getByRole<HTMLInputElement>("checkbox", {
		name: "Select this video",
	});
	const clipChecks = () =>
		screen
			.getAllByRole<HTMLInputElement>("checkbox", { name: "Select this clip" })
			.map((box) => box.checked);
	await userEvent.click(video);
	expect(clipChecks()).toEqual([true, true]);
	await userEvent.click(
		screen.getAllByRole("checkbox", { name: "Select this clip" })[0]!,
	);
	expect(video.checked).toBe(false);
	expect(clipChecks()).toEqual([false, true]);
	expect(screen.getByText("1 selected")).toBeTruthy();
});
test("streamer setup has no unsaved changes when the default style loads late", async () => {
	dropResource("snapshot:templates");
	let load!: (catalog: unknown) => void;
	mocks.templateCatalog.mockImplementationOnce(
		() => new Promise<undefined>((resolve) => (load = resolve as typeof load)),
	);
	render(
		<SetupTab
			creator={{
				id: "late",
				name: "Late",
				channels: {},
				channel: "",
				campaign_keys: [],
				campaign_use: "",
				live_job: null,
			}}
		/>,
	);
	load({ own: [], builtin: BUILTIN_TEMPLATES, default: BUILTIN_TEMPLATES[0]!.id });
	await screen.findByRole("combobox", { name: "Style" });
	expect(screen.queryByText("You have unsaved changes")).toBeNull();
	dropResource("snapshot:templates");
});
test("video selection uses keyboard and deleting requires confirmation", async () => {
	openClip(null);
	const state = clipFixture();
	const action = mocks.action.mockClear();
	mocks.snapshot.mockResolvedValue(state);
	await refreshSnapshot();
	render(
		<>
			<JobList />
			<AskHost />
		</>,
	);
	const selection = screen.getByRole("checkbox", { name: "Select this video" });
	selection.focus();
	await userEvent.keyboard(" ");
	expect(screen.getByText("1 selected")).toBeTruthy();
	await userEvent.click(screen.getByRole("button", { name: "Delete this clip" }));
	await screen.findByRole("dialog", { name: "Delete this clip?" });
	await userEvent.click(
		within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }),
	);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(action).not.toHaveBeenCalled();
	await userEvent.click(screen.getByRole("button", { name: "Delete this clip" }));
	await userEvent.click(
		within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }),
	);
	expect(action).toHaveBeenCalledWith({ type: "deleteClip", id: "clip" });
});

test("the tour opens from the menu, moves both ways, can be skipped and returns to Home", async () => {
	setup();
	fireEvent.keyDown(window, { key: "1", metaKey: true });
	await userEvent.click(await screen.findByRole("button", { name: "Menu" }));
	await userEvent.click(await screen.findByRole("button", { name: "Take the tour" }));
	await screen.findByRole("dialog", { name: "Welcome to Cutsy" });
	await userEvent.click(screen.getByRole("button", { name: "Next" }));
	await screen.findByRole("dialog", { name: "Start with any video" });
	await userEvent.click(screen.getByRole("button", { name: "Back" }));
	await screen.findByRole("dialog", { name: "Welcome to Cutsy" });
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(screen.getByRole("heading", { name: "Home" })).toBeTruthy();

	await userEvent.click(screen.getByRole("button", { name: "Menu" }));
	await userEvent.click(await screen.findByRole("button", { name: "Take the tour" }));
	await screen.findByRole("dialog", { name: "Welcome to Cutsy" });
	await userEvent.click(screen.getByRole("button", { name: "Skip tour" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("closing flushes pending fields and restores the look and transcript on reopen", async () => {
	const state = clipFixture();
	const clip = state.clips[0]!;
	mocks.snapshot.mockImplementation(async () => structuredClone(state));
	const jobs = mocks.jobs.mockClear().mockImplementation(async ({ changes }) => {
		Object.assign(clip, changes);
		return { clip };
	});
	await refreshSnapshot();
	openClip("clip");
	const first = render(<ClipDialog />);
	fireEvent.change(screen.getByPlaceholderText("What the post is called"), {
		target: { value: "Updated" },
	});
	fireEvent.change(screen.getByPlaceholderText("The text on top of the clip"), {
		target: { value: "New heading" },
	});
	fireEvent.change(screen.getByLabelText("Word 1"), { target: { value: "herd" } });
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	first.unmount();
	openClip("clip");
	render(<ClipDialog />);
	expect(screen.getByDisplayValue("Updated")).toBeTruthy();
	expect(screen.getByDisplayValue("New heading")).toBeTruthy();
	expect(screen.getByDisplayValue("herd")).toBeTruthy();
	fireEvent.change(screen.getByPlaceholderText("Write a caption"), {
		target: { value: "New caption" },
	});
	await userEvent.click(screen.getByLabelText("Close Updated"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(jobs.mock.calls.at(-1)![0].changes).not.toHaveProperty("title");
	expect(clip).toMatchObject({ title: "Updated", description: "New caption" });
	jobs.mockReset();
});

test("native exit freezes the editor before a slow save and cancellation restores input", async () => {
	mocks.snapshot.mockResolvedValue(clipFixture());
	await refreshSnapshot();
	openClip("clip");
	render(<ClipDialog />);
	const input = screen.getByPlaceholderText("The text on top of the clip");
	const change = (value: string) => fireEvent.change(input, { target: { value } });
	let finish!: () => void;
	const jobs = mocks.jobs.mockReset().mockImplementationOnce(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	try {
		change("Before quit");
		const save = flushEditor({ reason: "quit", deadline: Date.now() + 5000 });
		expect(document.body.inert).toBe(true);
		await waitFor(() => expect(jobs).toHaveBeenCalledTimes(1));
		change("While saving");
		expect(screen.getByDisplayValue("Before quit")).toBeTruthy();
		finish();
		await expect(save).resolves.toBe(true);
		expect(document.body.inert).toBe(true);
		resumeEditor("quit");
		expect(document.body.inert).toBe(false);
		change("After cancellation");
		await flushEditor({ reason: "update", deadline: Date.now() + 5000 });
		expect(jobs.mock.calls.at(-1)![0].changes.draft.hook).toBe("After cancellation");
	} finally {
		resumeEditor("quit");
		resumeEditor("update");
		jobs.mockReset();
	}
});

test("the update button opens a dialog with release notes that installs the update", async () => {
	const state = { can: true, why: "", version: "0.2.0", switching: "" };
	mocks.maintenance.mockImplementation(async (request: { type: string }) => {
		if (request.type === "updates") return { update: null, updated: null, state };
		if (request.type === "releaseNotes")
			return {
				items: ["**Faster captions.** Renders twice as fast."],
				more: 2,
				published: "",
			};
		return null;
	});
	const { unmount } = render(<UpdateButton className="" />);
	await userEvent.click(await screen.findByRole("button", { name: "Update to 0.2.0" }));
	const dialog = await screen.findByRole("dialog", { name: "Update Cutsy?" });
	expect(await within(dialog).findByText("Faster captions.")).toBeTruthy();
	expect(within(dialog).getByRole("link", { name: /Plus 2 more changes/ })).toBeTruthy();
	await userEvent.click(within(dialog).getByRole("button", { name: "Update" }));
	expect(mocks.maintenance).toHaveBeenCalledWith({ type: "updateInstall" });
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	unmount();
	queryClient.clear();
});

test("the updates page is usable while the check is still asking the internet", async () => {
	const state = {
		can: true,
		why: "",
		auto: false,
		doing: "",
		error: "",
		percent: 0,
		version: "",
		phase: "idle",
		switching: "",
		canSwitch: true,
		channel: "stable",
		os: "darwin",
		arch: "arm64",
	};
	mocks.maintenance.mockImplementation((request: { type: string; check?: boolean }) =>
		request.type === "updates" && request.check === false
			? Promise.resolve({ update: null, updated: null, state })
			: new Promise(() => {}),
	);
	navigate({ view: "settings", tab: "updates" });
	const { unmount } = render(<Settings data={data} />);
	await screen.findByRole("radio", { name: "Nightly" });
	expect(screen.getByRole("region", { name: "Report a bug" })).toBeTruthy();
	expect(screen.getByText("Checking for updates…")).toBeTruthy();
	unmount();
	queryClient.clear();
});

test("switching release channel asks first and bug reports prefill a GitHub issue", async () => {
	mocks.maintenance.mockImplementation(async (request: { type: string }) =>
		request.type === "updates"
			? {
					update: null,
					updated: null,
					state: {
						can: true,
						why: "",
						auto: false,
						doing: "",
						error: "",
						percent: 0,
						version: "",
						phase: "idle",
						switching: "",
						canSwitch: true,
						channel: "stable",
						os: "darwin",
						arch: "arm64",
					},
				}
			: null,
	);
	navigate({ view: "settings", tab: "updates" });
	render(
		<>
			<Settings data={data} />
			<AskHost />
		</>,
	);
	const nightly = await screen.findByRole("radio", { name: "Nightly" });
	// ui-sdk radios switch on click; userEvent's pointer sequence does not reach them in jsdom.
	fireEvent.click(nightly);
	const confirm = () => screen.findByRole("dialog", { name: "Switch to Nightly?" });
	await userEvent.click(within(await confirm()).getByRole("button", { name: "Cancel" }));
	await waitFor(() =>
		expect(screen.queryByRole("dialog", { name: "Switch to Nightly?" })).toBeNull(),
	);
	expect(mocks.maintenance).not.toHaveBeenCalledWith(
		expect.objectContaining({ type: "updateChannel" }),
	);
	fireEvent.click(nightly);
	await userEvent.click(within(await confirm()).getByRole("button", { name: "Switch" }));
	expect(mocks.maintenance).toHaveBeenCalledWith({
		type: "updateChannel",
		channel: "nightly",
	});
	// Closing the dialog returns focus to the radio; type only after that settles.
	await waitFor(() =>
		expect(screen.queryByRole("dialog", { name: "Switch to Nightly?" })).toBeNull(),
	);

	const report = within(screen.getByRole("region", { name: "Report a bug" }));
	await userEvent.type(report.getByLabelText("Title"), "Export hangs");
	const issue = new URL(
		report.getByRole("link", { name: /Open GitHub issue/ }).getAttribute("href") ?? "",
	);
	expect(issue.pathname).toBe("/nexzenhq/cutsy/issues/new");
	expect(issue.searchParams.get("title")).toBe("Export hangs");
	expect(issue.searchParams.get("body")).toContain("(Stable)");
	expect(issue.searchParams.get("body")).toContain("macOS arm64");
});

test("first launch runs setup, finishing lands on Home and it can be run again", async () => {
	const state = structuredClone({ ...data, settings: {} });
	mocks.snapshot.mockImplementation(async () => structuredClone(state));
	mocks.action.mockImplementation(async (action) => {
		if (action.type === "saveSettings") Object.assign(state.settings, action.settings);
		return undefined;
	});
	await refreshSnapshot();
	render(<App />);
	await screen.findByRole("heading", { name: "Welcome to Cutsy" }, { timeout: 5000 });
	expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
	await userEvent.click(screen.getByRole("button", { name: "Get started" }));
	await screen.findByRole("heading", { name: "Install the video tools" });
	await userEvent.click(screen.getByRole("button", { name: "Continue" }));
	await screen.findByRole("heading", { name: "Connect your AI" });
	await userEvent.click(screen.getByRole("button", { name: "Back" }));
	await screen.findByRole("heading", { name: "Install the video tools" });
	await userEvent.click(screen.getByRole("button", { name: "Continue" }));
	await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
	await screen.findByRole("heading", { name: "Add a streamer" });
	await userEvent.click(screen.getByRole("button", { name: "Skip" }));
	await userEvent.click(await screen.findByRole("button", { name: "Start clipping" }));
	await screen.findByRole("heading", { name: "Home" });
	expect(mocks.action).toHaveBeenCalledWith({
		type: "saveSettings",
		settings: { setupDone: true },
	});
	await userEvent.click(screen.getByRole("button", { name: "Menu" }));
	await userEvent.click(await screen.findByRole("button", { name: "Run setup" }));
	await screen.findByRole("heading", { name: "Welcome to Cutsy" });
	await userEvent.click(screen.getByRole("button", { name: "Skip setup" }));
	await screen.findByRole("heading", { name: "Home" });
});

test("tool installs show download progress and the cause of a failure", () => {
	render(
		<Tools
			speech
			data={{
				tools: { "speech-en": false, "speech-ar": false },
				installs: {
					"speech-en": {
						stage: "download",
						bytes: 5 * 1048576,
						total: 20 * 1048576,
						error: "",
					},
					"speech-ar": {
						stage: "failed",
						bytes: 0,
						total: 0,
						error: "getaddrinfo ENOTFOUND github.com",
					},
				},
			}}
		/>,
	);
	expect(screen.getByText("5.0 of 20 MB")).toBeTruthy();
	expect(screen.getByText("Downloading")).toBeTruthy();
	expect(screen.getByRole("alert").textContent).toBe(
		"Couldn't install: getaddrinfo ENOTFOUND github.com",
	);
	expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
});
