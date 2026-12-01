import { test, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Snapshot } from "../../src/shared/model";
const mocks = vi.hoisted(() => ({
	snapshot: vi.fn(),
	action: vi.fn(),
	mediaUrl: vi.fn(async () => ""),
	thumbnailUrl: vi.fn(async () => ""),
}));
vi.mock("../../src/mainview/lib/api", () => ({
	api: { ...mocks, ready: vi.fn(async () => {}), onChanged: () => () => {} },
}));
import { App } from "../../src/mainview/App";
const data: Snapshot = {
	jobs: [],
	clips: [],
	creators: [],
	templates: [],
	campaigns: [],
	accounts: [],
	posts: [],
	events: [],
	usage: [],
	settings: { setupDone: true },
	tools: {},
	storage: { path: "/fixture", free: 1000, total: 2000 },
	ai: {
		provider: "custom",
		models: ["fixture"],
		baseUrl: "http://localhost:1234/v1",
		hasKey: false,
	},
};
function setup() {
	const state = structuredClone(data);
	mocks.snapshot.mockImplementation(async () => structuredClone(state));
	mocks.action.mockImplementation(async (action) => {
		if (action.type === "saveSettings") Object.assign(state.settings, action.settings);
		return undefined;
	});
	render(<App />);
}
test("sidebar button and Glassrune shortcuts collapse and restore with focus", async () => {
	setup();
	const toggle = await screen.findByRole("button", { name: "Collapse sidebar" });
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
test("palette and settings use Glassrune chords; plain keys do nothing", async () => {
	setup();
	await screen.findByRole("heading", { name: "Home" });
	fireEvent.keyDown(window, { key: "p" });
	expect(screen.queryByRole("dialog")).toBeNull();
	fireEvent.keyDown(window, { key: "p", metaKey: true });
	await screen.findByRole("dialog", { name: "Search Cutsy" });
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	fireEvent.keyDown(window, { key: ",", metaKey: true });
	await screen.findByRole("heading", { name: "Your AI, your choice" });
});
test("Escape closes import without clearing its typed link", async () => {
	setup();
	await screen.findByRole("heading", { name: "Home" });
	fireEvent.keyDown(window, { key: "i", metaKey: true });
	const input = await screen
		.findByRole("dialog", { name: "Import video" })
		.then((dialog) => dialog.querySelector("input")!);
	await userEvent.type(input, "https://youtu.be/fixture");
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	fireEvent.keyDown(window, { key: "i", metaKey: true });
	expect(
		(
			(await screen
				.findByRole("dialog", { name: "Import video" })
				.then((dialog) => dialog.querySelector("input")!)) as HTMLInputElement
		).value,
	).toBe("https://youtu.be/fixture");
});

test("source grouped clip exposes preview, posting editor and download actions", async () => {
	const { ClipCard } = await import("../../src/mainview/components/ClipCard");
	const { pickSchema, styleSchema } = await import("../../src/shared/model");
	const open = vi.fn();
	render(
		<ClipCard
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
			onOpen={open}
		/>,
	);
	await userEvent.click(
		screen.getByRole("button", { name: "Preview A full readable title" }),
	);
	expect(
		(screen.getByRole("button", { name: "Post" }) as HTMLButtonElement).disabled,
	).toBe(true);
	expect(open).toHaveBeenCalledTimes(1);
	await userEvent.click(screen.getByRole("button", { name: "Download" }));
	expect(mocks.action).toHaveBeenCalledWith({ type: "exportClip", id: "clip" });
});

test("video selection uses keyboard and deleting requires confirmation", async () => {
	const { VideoLibrary } = await import("../../src/mainview/components/VideoLibrary");
	const { pickSchema, styleSchema, optionsSchema } =
		await import("../../src/shared/model");
	const state = structuredClone(data);
	state.jobs.push({
		id: "source",
		title: "Fixture source",
		source: "/fixture.mp4",
		kind: "file",
		state: "succeeded",
		stage: "Ready",
		progress: 100,
		options: optionsSchema.parse({}),
		checkpoint: { duration: 7.4 },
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
		words: [],
		style: styleSchema.parse({}),
		state: "succeeded",
		error: null,
		revision: 1,
		renderedRevision: 1,
		file: "/fixture.mp4",
	});
	const action = vi.fn(async () => undefined);
	render(<VideoLibrary data={state} act={action} onOpen={() => {}} />);
	const selection = screen.getByRole("checkbox", { name: "Select this video" });
	selection.focus();
	await userEvent.keyboard(" ");
	expect(screen.getByText("1 selected")).toBeTruthy();
	await userEvent.click(screen.getByRole("button", { name: "Delete this clip" }));
	await screen.findByRole("dialog", { name: "Delete this clip?" });
	await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(action).not.toHaveBeenCalled();
	await userEvent.click(screen.getByRole("button", { name: "Delete this clip" }));
	await userEvent.click(
		await screen.findByRole("button", { name: "Delete", exact: true }),
	);
	expect(action).toHaveBeenCalledWith({ type: "deleteClip", id: "clip" });
});
