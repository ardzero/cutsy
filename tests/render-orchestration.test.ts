import { test, expect } from "bun:test";
import { mkdtempSync, rmSync, existsSync, symlinkSync } from "node:fs";
import { Renderer } from "../src/bun/backend/render";
import { optionsSchema, type Clip } from "../src/shared/model";

test("short odd-sized video without audio falls back encoder and publishes only after a cover", async () => {
	for (const mode of ["success", "hdr", "cover-failure", "cancel"] as const) {
		const folder = mkdtempSync("/tmp/cutsy-render-orchestration-");
		symlinkSync(`${process.cwd()}/assets/fonts`, `${folder}/fonts`);
		const controller = new AbortController();
		const calls: string[][] = [];
		const tools = { store: { root: folder }, path: (id: string) => id } as never;
		const runner = (async (args: string[]) => {
			calls.push(args);
			if (args[0] === "ffprobe")
				return {
					stdout: JSON.stringify({
						format: { duration: 1 },
						streams: [
							{
								codec_type: "video",
								width: 641,
								height: 361,
								color_transfer: mode === "hdr" ? "smpte2084" : "bt709",
							},
						],
					}),
				};
			const output = args.at(-1)!;
			if (args.includes("h264_videotoolbox")) {
				await Bun.write(output, "partial hardware");
				throw new Error("hardware unavailable");
			}
			if (output.endsWith(".jpg") && mode === "cover-failure")
				throw new Error("cover failed");
			await Bun.write(output, "fixture output");
			if (output.endsWith(".jpg") && mode === "cancel") controller.abort();
			return { stdout: "" };
		}) as never;
		const clip = {
			id: "clip",
			jobId: "job",
			revision: 1,
			start: 0,
			end: 0.1,
			style: optionsSchema.parse({}).style,
			words: [],
			hook: "",
			title: "",
			description: "",
			highlight_words: [],
		} as unknown as Clip;
		try {
			const render = new Renderer(tools, runner).render(
				"fixture",
				clip,
				folder,
				controller.signal,
				() => {},
			);
			if (["success", "hdr"].includes(mode))
				expect(await render).toBe(`${folder}/clip-1.mp4`);
			else await expect(render).rejects.toThrow();
			expect(existsSync(`${folder}/clip-1.mp4`)).toBe(["success", "hdr"].includes(mode));
			expect(existsSync(`${folder}/clip-1.mp4.partial.mp4`)).toBe(false);
			expect(existsSync(`${folder}/clip-1.jpg.partial.jpg`)).toBe(false);
			expect(calls.some((args) => args.includes("libx264"))).toBe(true);
			const graph = calls.find((args) => args.includes("-filter_complex"))!;
			expect(graph[graph.indexOf("-filter_complex") + 1]!.includes("tonemap=hable")).toBe(
				mode === "hdr",
			);
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	}
});
