import { join } from "node:path";
import { Creators } from "../src/bun/backend/creators";
import { AppService } from "../src/bun/backend/service";
import type { Store } from "../src/bun/backend/store";
import type { Tools } from "../src/bun/backend/tools";
import type { Clip } from "../src/shared/model";

export const seedCreatorFixture = async (store: Store, tools: Tools) => {
	await tools.install("ffprobe");
	const source = join(store.root, "tmp", "creator-fixture.mp4");
	const logo = join(store.root, "tmp", "logo.png");
	for (const args of [
		[
			"-f",
			"lavfi",
			"-i",
			"color=c=navy:s=640x360:r=24",
			"-t",
			"6",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			source,
		],
		["-f", "lavfi", "-i", "color=c=yellow:s=200x80", "-frames:v", "1", logo],
	]) {
		const process = Bun.spawn([tools.path("ffmpeg"), "-y", ...args], {
			stdout: "ignore",
			stderr: "pipe",
		});
		if (await process.exited) throw Error(await new Response(process.stderr).text());
	}
	const service = new AppService(store, tools, {
		pickFiles: async () => [source],
		pickFolder: async () => null,
		openPath: () => {},
	});
	const creators = new Creators(store, tools);
	const creator = creators.create({ name: "Packaged sponsor fixture" });
	const style = service.templates.add("Fixture style", {
		...service.templates.pick("b-clean").look,
		cap: { ...service.templates.pick("b-clean").look.cap, show: false },
		hook: { ...service.templates.pick("b-clean").look.hook, show: false },
	});
	creators.update(creator.id, { template: style.id, cam_none: true });
	const campaign = creators.addCampaign(
		{ name: "Local sponsor", brief: "Use #LocalSponsor" },
		creator.id,
	).campaign;
	creators.editCampaign(campaign.key, {
		ready: true,
		overlay_text: "LOCAL SPONSOR FIXTURE",
		rules: { min_len: 5, max_len: 10, max_clips: 1 },
	});
	await creators.uploadLogo(
		campaign.key,
		Buffer.from(await Bun.file(logo).arrayBuffer()).toString("base64"),
	);
	const result = await service.action({
		type: "importFiles",
		options: { creatorId: creator.id } as never,
	});
	if (!result.ok) throw Error(result.error);
	const job = store.jobs().find((j) => j.options.creatorId === creator.id)!;
	if (
		job.options.minLength !== 5 ||
		job.options.maxClips !== 1 ||
		job.checkpoint.campaignKey !== campaign.key ||
		job.options.style.look?.cap.show !== false
	)
		throw Error("Import did not inherit settings");
	store.patchJob(job.id, {
		state: "succeeded",
		checkpoint: { ...job.checkpoint, source, duration: 6 },
	});
	const clip: Clip = {
		id: "creator-fixture",
		jobId: job.id,
		start: 0,
		end: 5,
		hook: "",
		title: "Local fixture",
		description: "",
		hashtags: creators.withTags(["Fixture"], campaign.key),
		highlight_words: [],
		score: 100,
		category: "other",
		reason: "local fixture",
		words: [],
		style: job.options.style,
		state: "queued",
		error: null,
		revision: 1,
		renderedRevision: 0,
		file: null,
	};
	store.saveClip(clip);
	const render = store.createJob(source, "render", job.options, "Fixture render");
	store.patchJob(render.id, { checkpoint: { clipId: clip.id } });
	store.set("listen", false);
	store.set("paused", false);
	await Bun.write(
		join(store.root, "fixture-settings.json"),
		JSON.stringify(
			{
				creator: creators.get(creator.id),
				campaign: creators.campaign(campaign.key),
				job,
				clip,
			},
			null,
			2,
		),
	);
	return clip.id;
};
