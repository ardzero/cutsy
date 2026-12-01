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

test("source grouped clip exposes preview, edit and download actions", async () => {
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
	await userEvent.click(screen.getByRole("button", { name: "Edit" }));
	expect(open).toHaveBeenCalledTimes(2);
	await userEvent.click(screen.getByRole("button", { name: "Download" }));
	expect(mocks.action).toHaveBeenCalledWith({ type: "exportClip", id: "clip" });
});
