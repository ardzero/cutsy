import { resetImportDrafts } from "../../src/mainview/lib/import-drafts";
import { test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { optionsSchema, type Snapshot } from "../../src/shared/model";
import { ImportDialog } from "../../src/mainview/components/ImportDialog";
import { Creators } from "../../src/mainview/components/Creators";
import { createAgent } from "@ui-sdk/react/agent";
import { Settings } from "../../src/mainview/components/Settings";
vi.mock("../../src/mainview/lib/api", () => ({
	api: { templateCatalog: vi.fn(), action: vi.fn(), styleUrl: vi.fn() },
}));
beforeEach(() => resetImportDrafts());
const importAction = async (action: { type: string; url?: string }) =>
	action.type === "previewImportUrl"
		? {
				url: action.url,
				title: "Fixture video",
				uploader: "Fixture",
				duration: 60,
				thumbnail: "",
			}
		: [];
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
	settings: {},
	tools: {},
	storage: { path: "/fixture", free: 1000, total: 2000 },
	ai: {
		provider: "custom",
		models: ["fixture"],
		baseUrl: "http://localhost:1234/v1",
		hasKey: false,
	},
};
test("import dialog has named agent controls and imports with validated options", async () => {
	const bridge = createAgent();
	const action = vi.fn(importAction);
	render(
		<ImportDialog
			open
			onOpenChange={() => {}}
			act={action}
			templates={[]}
			creators={[]}
		/>,
	);
	await act(async () => {
		await Promise.resolve();
	});
	const entries = bridge
		.snapshot()
		.filter(
			(entry) =>
				!entry.offPage && entry.component !== "more" && entry.component !== "closed",
		);
	for (const entry of entries)
		expect(entry.label, `${entry.component} needs a label`).toBeTruthy();
	expect(entries.some((e) => e.label === "Video link")).toBe(true);
	await userEvent.type(
		screen.getByRole("textbox", { name: "Video link" }),
		"https://youtu.be/abcdefghijk",
	);
	await userEvent.click(screen.getByRole("button", { name: "Find clips" }));
	await waitFor(() =>
		expect(action).toHaveBeenCalledWith({
			type: "importBatch",
			fileIds: [],
			urls: ["https://youtu.be/abcdefghijk"],
			options: optionsSchema.parse({ hookText: "", descriptionText: "" }),
		}),
	);
});
test("creator form saves entered values and cancel exits editing", async () => {
	const action = vi.fn(async () => undefined);
	render(<Creators creators={[]} act={action} />);
	await userEvent.click(screen.getByRole("button", { name: "Add creator" }));
	await userEvent.type(
		screen.getByRole("textbox", { name: "Creator name" }),
		"Fixture creator",
	);
	await userEvent.type(
		screen.getByRole("textbox", { name: "Channel link" }),
		"https://twitch.tv/fixture",
	);
	await userEvent.click(screen.getByRole("button", { name: "Save creator" }));
	await waitFor(() =>
		expect(action).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "saveEntity",
				entity: expect.objectContaining({ name: "Fixture creator" }),
			}),
		),
	);
	await userEvent.click(screen.getByRole("button", { name: "Add creator" }));
	await userEvent.click(screen.getByRole("button", { name: "Cancel changes" }));
	expect(screen.queryByRole("textbox", { name: "Creator name" })).toBeNull();
});
test("AI key field is secret and cleared after saving", async () => {
	const action = vi.fn(async () => undefined);
	const bridge = createAgent();
	render(<Settings data={data} act={action} />);
	await userEvent.type(screen.getByLabelText("API key"), "synthetic-only-secret");
	await userEvent.click(screen.getByRole("button", { name: "Save AI settings" }));
	await waitFor(() =>
		expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe(""),
	);
	expect(JSON.stringify(bridge.snapshot())).not.toContain("synthetic-only-secret");
});

test("reference composer validates options and exposes named agent controls", async () => {
	const { VideoComposer } = await import("../../src/mainview/components/VideoComposer");
	const bridge = createAgent();
	const action = vi.fn(importAction);
	render(<VideoComposer data={data} act={action} variant="compact" />);
	await userEvent.type(
		screen.getByRole("textbox", { name: "Video link" }),
		"https://youtu.be/abcdefghijk",
	);
	await userEvent.click(screen.getByRole("button", { name: "Options" }));
	await userEvent.clear(screen.getByRole("textbox", { name: "How many" }));
	await userEvent.type(screen.getByRole("textbox", { name: "How many" }), "3");
	const entries = bridge
		.snapshot()
		.filter((entry) => !entry.offPage && !["more", "closed"].includes(entry.component));
	for (const entry of entries) expect(entry.label).toBeTruthy();
	await userEvent.click(screen.getByRole("button", { name: "Make clips" }));
	await waitFor(() =>
		expect(action).toHaveBeenCalledWith({
			type: "importBatch",
			fileIds: [],
			urls: ["https://youtu.be/abcdefghijk"],
			options: optionsSchema.parse({ maxClips: 3, hookText: "", descriptionText: "" }),
		}),
	);
	expect(
		(screen.getByRole("textbox", { name: "Video link" }) as HTMLInputElement).value,
	).toBe("");
});

test("composer submits ranges, manual text and caption controls without losing links", async () => {
	const { VideoComposer } = await import("../../src/mainview/components/VideoComposer");
	const action = vi.fn(importAction);
	render(<VideoComposer data={data} act={action} variant="compact" />);
	await userEvent.type(
		screen.getByRole("textbox", { name: "Video link" }),
		"https://youtu.be/abcdefghijk",
	);
	await userEvent.click(screen.getByRole("button", { name: "Options" }));
	await userEvent.type(
		screen.getByRole("textbox", { name: "Big text on every clip (optional)" }),
		"Visit @creator https://example.com",
	);
	await userEvent.type(
		screen.getByRole("textbox", { name: "Description for every clip (optional)" }),
		"@creator\nhttps://example.com #campaign",
	);
	await userEvent.type(screen.getByRole("spinbutton", { name: "From minute" }), "0.25");
	await userEvent.type(screen.getByRole("spinbutton", { name: "Up to minute" }), "1.5");
	await userEvent.click(screen.getByRole("button", { name: "Increase How many" }));
	screen.getByRole("checkbox", { name: "Generate captions" }).focus();
	await userEvent.keyboard(" ");
	await userEvent.click(screen.getByRole("button", { name: "Make clips" }));
	await waitFor(() =>
		expect(action).toHaveBeenCalledWith(
			expect.objectContaining({
				options: expect.objectContaining({
					rangeStart: 15,
					rangeEnd: 90,
					maxClips: 7,
					captions: false,
					hookText: "Visit @creator https://example.com",
					descriptionText: "@creator\nhttps://example.com #campaign",
					style: expect.objectContaining({ captions: false }),
				}),
			}),
		),
	);
});

test("spoken-language segments support arrow-key selection", async () => {
	const { VideoComposer } = await import("../../src/mainview/components/VideoComposer");
	render(
		<VideoComposer data={data} act={vi.fn(async () => undefined)} variant="compact" />,
	);
	await userEvent.click(screen.getByRole("button", { name: "Options" }));
	screen.getByRole("radio", { name: /English/ }).focus();
	await userEvent.keyboard("{ArrowRight}");
	expect(screen.getByRole("radio", { name: /Arabic/ }).getAttribute("aria-checked")).toBe(
		"true",
	);
	await userEvent.keyboard("{ArrowLeft}");
	expect(
		screen.getByRole("radio", { name: /English/ }).getAttribute("aria-checked"),
	).toBe("true");
});

test("saved style edits preserve identity and reach persistence", async () => {
	const { Styles } = await import("../../src/mainview/components/Styles");
	const { api } = await import("../../src/mainview/lib/api");
	const { cleanLook } = await import("../../src/shared/templates");
	vi.spyOn(api, "templateCatalog").mockResolvedValue({
		builtin: [],
		own: [
			{
				id: "fixture-style",
				name: "My style",
				look: cleanLook({ cap: { size: 70 } }),
				builtin: false,
			},
		],
		default: "fixture-style",
		fonts: {},
		anims: {},
		layouts: {},
		em: {},
		hk: {},
	});
	vi.spyOn(api, "action").mockResolvedValue({});
	vi.spyOn(api, "styleUrl").mockResolvedValue("/fixture.mp4");
	const action = vi.fn(async () => undefined);
	render(
		<Styles
			templates={[
				{
					id: "fixture-style",
					kind: "template",
					name: "My style",
					data: {},
					updatedAt: 0,
				},
			]}
			act={action}
		/>,
	);
	await userEvent.click(await screen.findByRole("button", { name: "Edit", exact: true }));
	const name = screen.getByRole("textbox", { name: "Style name" });
	await userEvent.clear(name);
	await userEvent.type(name, "Updated style");
	await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
	await waitFor(() =>
		expect(action).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "templateEdit",
				id: "fixture-style",
				name: "Updated style",
				look: expect.objectContaining({ cap: expect.objectContaining({ size: 70 }) }),
			}),
		),
	);
});
