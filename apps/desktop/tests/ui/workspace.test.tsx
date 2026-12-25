import { resetImportDrafts } from "../../src/mainview/lib/import-drafts";
import { test, expect, vi, beforeEach } from "vitest";
import { render, renderHook, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { optionsSchema, type Snapshot } from "../../src/shared/model";
import { cleanLook } from "../../src/shared/templates";
import { Composer } from "../../src/mainview/screens/composer/Composer";
import { Styles } from "../../src/mainview/screens/styles/Styles";
import { api } from "../../src/mainview/lib/api";
import { setShell, navigate } from "../../src/mainview/lib/store";
import {
	dropResource,
	invalidateResources,
	useLive,
} from "../../src/mainview/lib/resource";
import { NewStreamerDialog } from "../../src/mainview/app/NewStreamer";
import { createAgent } from "@ui-sdk/react/agent";
import { AIForm } from "../../src/mainview/screens/AI";
vi.mock("../../src/mainview/lib/api", () => ({
	api: {
		templateCatalog: vi.fn(async () => undefined),
		creator: vi.fn(async () => []),
		snapshot: vi.fn(),
		action: vi.fn(),
		styleUrl: vi.fn(),
	},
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
	settings: {},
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
test("Home composer has named agent controls and imports with validated options", async () => {
	const bridge = createAgent();
	const action = vi.mocked(api.action).mockImplementation(importAction);
	render(<Composer variant="hero" />);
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
	await userEvent.click(screen.getByRole("button", { name: "Make clips" }));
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
	const action = vi
		.mocked(api.creator)
		.mockResolvedValue({ id: "creator" } as Awaited<ReturnType<typeof api.creator>>);
	setShell({ newStreamer: true });
	render(<NewStreamerDialog />);
	await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Fixture creator");
	await userEvent.type(
		screen.getByRole("textbox", { name: "Channel link" }),
		"https://twitch.tv/fixture",
	);
	await userEvent.click(screen.getByRole("button", { name: "Create workspace" }));
	await waitFor(() =>
		expect(action).toHaveBeenCalledWith({
			action: "create",
			data: { name: "Fixture creator", channel: "https://twitch.tv/fixture" },
		}),
	);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	act(() => {
		setShell({ newStreamer: true });
		navigate({ view: "home" });
	});
	await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
	expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
});
test("AI key field is secret and cleared after saving", async () => {
	const action = vi.fn(async () => undefined);
	const bridge = createAgent();
	render(<AIForm ai={data.ai} act={action} />);
	await userEvent.type(screen.getByLabelText("API key"), "synthetic-only-secret");
	await userEvent.click(screen.getByRole("button", { name: "Save AI settings" }));
	await waitFor(() =>
		expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe(""),
	);
	expect(JSON.stringify(bridge.snapshot())).not.toContain("synthetic-only-secret");
});

test("AI models come from a searchable list, keep fallback order and accept custom IDs", async () => {
	const act = vi.fn(async () => undefined);
	vi.mocked(api.action)
		.mockClear()
		.mockImplementation(async () => ["model-a", "model-b"]);
	render(<AIForm ai={data.ai} act={act} />);
	await userEvent.click(screen.getByRole("button", { name: "Show models" }));
	await userEvent.click(await screen.findByRole("option", { name: "model-b" }));
	expect(api.action).toHaveBeenCalledTimes(1);
	await userEvent.type(
		screen.getByLabelText("Models in fallback order"),
		"my-local-model",
	);
	await userEvent.click(
		await screen.findByRole("option", { name: /Use “my-local-model”/ }),
	);
	await userEvent.click(screen.getByRole("button", { name: "Save AI settings" }));
	await waitFor(() =>
		expect(act).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "saveAI",
				models: ["fixture", "model-b", "my-local-model"],
			}),
		),
	);
});

test("reference composer validates options and exposes named agent controls", async () => {
	const bridge = createAgent();
	const action = vi.mocked(api.action).mockClear().mockImplementation(importAction);
	render(<Composer variant="compact" />);
	await userEvent.type(
		screen.getByRole("textbox", { name: "Video link" }),
		"https://youtu.be/abcdefghijk",
	);
	await userEvent.click(screen.getByRole("button", { name: "Options" }));
	await userEvent.clear(screen.getByLabelText("How many"));
	await userEvent.type(screen.getByLabelText("How many"), "3");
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
	const action = vi.mocked(api.action).mockClear().mockImplementation(importAction);
	render(<Composer variant="compact" />);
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
	await userEvent.click(screen.getByRole("button", { name: "More: How many" }));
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
	render(<Composer variant="compact" />);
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
	const action = vi.spyOn(api, "action").mockResolvedValue({});
	vi.spyOn(api, "styleUrl").mockResolvedValue("/fixture.mp4");
	dropResource("snapshot:templates");
	navigate({ view: "styles" });
	render(<Styles />);
	await userEvent.click(await screen.findByRole("button", { name: "Edit", exact: true }));
	const name = await screen.findByRole("textbox", { name: "Style name" });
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

test("streamer imports inherit current campaign and language settings after navigation", async () => {
	const action = vi.mocked(api.action).mockClear().mockImplementation(importAction);
	const { rerender } = render(<Composer variant="compact" creatorId="first" />);
	rerender(<Composer variant="compact" creatorId="second" />);
	await userEvent.type(
		screen.getByRole("textbox", { name: "Video link" }),
		"https://youtu.be/abcdefghijk",
	);
	await userEvent.click(screen.getByRole("button", { name: "Make clips" }));
	await waitFor(() =>
		expect(action).toHaveBeenCalledWith({
			type: "importBatch",
			fileIds: [],
			urls: ["https://youtu.be/abcdefghijk"],
			options: { creatorId: "second" },
		}),
	);
});
test("repeated invalidations coalesce while a resource is loading", async () => {
	let finish!: (value: string) => void;
	const loader = vi.fn(
		() =>
			new Promise<string>((resolve) => {
				finish = resolve;
			}),
	);
	const key = "test:slow-resource";
	const { result } = renderHook(() => useLive(key, loader));
	for (let i = 0; i < 3; i++) act(() => invalidateResources(key));
	expect(loader).toHaveBeenCalledTimes(1);
	await act(async () => finish("first"));
	expect(loader).toHaveBeenCalledTimes(2);
	await act(async () => finish("second"));
	expect(result.current.data).toBe("second");
});
