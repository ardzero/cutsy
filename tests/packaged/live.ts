import { Creators } from "../../src/bun/backend/creators";
import { CreatorSignals } from "../../src/bun/backend/creator-signals";
import { join } from "node:path";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { Store } from "../../src/bun/backend/store";
import { Tools, loadManifest } from "../../src/bun/backend/tools";
import { nativeCaptureDriver } from "../../src/bun/backend/live/capture";
import { run } from "../../src/bun/backend/process";

export const setupLive = async (root: string) => {
	const store = new Store(root);
	store.set("paused", false);
	store.set("listen", false);
	const tools = new Tools(store, await loadManifest("assets/tool-manifest.json"));
	await tools.install("ffmpeg");
	await tools.install("ffprobe");
	const folder = join(root, "tmp", "hls");
	mkdirSync(folder, { recursive: true });
	const generator = Bun.spawn(
		[
			tools.path("ffmpeg"),
			"-y",
			"-v",
			"error",
			"-re",
			"-f",
			"lavfi",
			"-i",
			"testsrc2=s=640x360:r=25",
			"-f",
			"lavfi",
			"-i",
			"sine=frequency=440:sample_rate=48000",
			"-c:v",
			"libx264",
			"-preset",
			"ultrafast",
			"-g",
			"50",
			"-c:a",
			"aac",
			"-f",
			"hls",
			"-hls_time",
			"2",
			"-hls_list_size",
			"0",
			"-hls_segment_filename",
			join(folder, "seg%05d.ts"),
			join(folder, "live.m3u8"),
		],
		{ stdout: "ignore", stderr: Bun.file(join(folder, "generator.log")) },
	);
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			const name = new URL(request.url).pathname.slice(1);
			if (!/^(live\.m3u8|seg\d+\.ts)$/.test(name))
				return new Response(null, { status: 404 });
			if (!existsSync(join(folder, name))) return new Response(null, { status: 404 });
			return new Response(Bun.file(join(folder, name)));
		},
	});
	const deadline = Date.now() + 15000;
	while (!existsSync(join(folder, "live.m3u8"))) {
		if (generator.exitCode !== null || Date.now() > deadline) {
			generator.kill();
			await generator.exited;
			server.stop(true);
			store.close();
			throw Error("HLS fixture did not produce a playlist");
		}
		await Bun.sleep(100);
	}
	const source = `http://127.0.0.1:${server.port}/live.m3u8`;
	store.set("internal.verificationLiveSource", source);
	if (process.env.CUTSY_LIVE_AUTOMATION === "1") {
		store.set("internal.verificationLiveAutomation", true);
		store.set("internal.verificationLiveChannel", "https://www.twitch.tv/fixture");
		const creator = new Creators(store).create({
			name: "Automatic fixture",
			channels: { twitch: "https://www.twitch.tv/fixture" },
			channel: "https://www.twitch.tv/fixture",
			auto_watch: true,
			captions: false,
			trigger_words: "",
			min_len: 10,
			max_len: 30,
			min_gap_min: 0,
			ai_every_min: 3,
		});
		new CreatorSignals(store).publish(creator.id, true);
	}
	store.close();
	return {
		source,
		tools,
		close: async () => {
			generator.kill();
			await generator.exited;
			server.stop(true);
		},
	};
};
export const checkLive = async (
	root: string,
	directory: string,
	fixture: Awaited<ReturnType<typeof setupLive>>,
	evaluate: (js: string, action?: unknown) => Promise<unknown>,
) => {
	const store = new Store(root);
	const action = async <T = Record<string, unknown>>(input: unknown): Promise<T> => {
		const result = (await evaluate("", input)) as {
			ok: boolean;
			data: T;
			error?: string;
		};
		if (!result.ok) throw Error(result.error);
		return result.data;
	};
	const wait = async (predicate: () => boolean, note: string) => {
		const end = Date.now() + 180000;
		while (Date.now() < end) {
			if (predicate()) return;
			await Bun.sleep(500);
		}
		throw Error(`Timed out: ${note}`);
	};
	try {
		if (store.get("internal.verificationLiveAutomation", false)) {
			await wait(
				() => store.jobs().some((j) => j.kind === "live"),
				"watch started recording",
			);
			let job = store.jobs().find((j) => j.kind === "live")!;
			const killed: number[] = [];
			if (process.env.CUTSY_LIVE_RECOVERY === "1") {
				const original = job.id;
				const capturePath = join(root, "jobs", original, "buffer", "capture.json");
				for (let attempt = 0; attempt < 7; attempt++) {
					await wait(
						() => {
							if (!existsSync(capturePath)) return false;
							const next = JSON.parse(readFileSync(capturePath, "utf8"));
							return next.state === "recording" && !killed.includes(next.pid);
						},
						`recorder for kill ${attempt + 1}`,
					);
					const identity = JSON.parse(readFileSync(capturePath, "utf8"));
					const actual = await nativeCaptureDriver.inspect(identity.pid);
					if (actual?.marker !== identity.marker || actual.started !== identity.started)
						throw Error("Recorder identity mismatch");
					process.kill(identity.pid, "SIGKILL");
					killed.push(identity.pid);
				}
				await wait(
					() => !!store.job(original)?.checkpoint.replacementLive,
					"fresh recording fallback after seven kills",
				);
				if (store.job(original)?.state !== "succeeded")
					throw Error("Old recording did not finish before replacement");
				job = store.job(String(store.job(original)!.checkpoint.replacementLive))!;
				if (!job || job.id === original) throw Error("Replacement recording missing");
			}
			await wait(
				() => store.clips(job.id).filter((c) => c.score > 0).length >= 2,
				"automatic judges clip",
			);
			const clip = store.clips(job.id).find((c) => c.score > 0)!;
			await wait(
				() =>
					store.clips(job.id).filter((c) => c.score > 0 && c.state === "succeeded")
						.length >= 2,
				"multiple automatic renders",
			);
			store.set("internal.verificationLiveOnline", false);
			await wait(
				() => store.job(job.id)?.state === "succeeded",
				"watch stopped recording",
			);
			return {
				passed: true,
				automatic: true,
				recorderKills: killed,
				freshFallback: killed.length === 7,
				watchStarted: true,
				watchStopped: true,
				clipId: clip.id,
				score: clip.score,
				fixtureTranscript: true,
				fixtureChat: true,
				mockedAI: true,
			};
		}
		const job = await action<{ id: string }>({
			type: "startLive",
			url: fixture.source,
			options: { captions: false, style: { captions: false } },
		});
		await wait(
			() =>
				Number(
					(store.job(job.id)?.checkpoint.live as { segments?: number } | undefined)
						?.segments,
				) >= 3,
			"three finalized segments",
		);
		const live = await action<{ videoClock: number }>({ type: "liveState", id: job.id });
		await action({ type: "clipLast", id: job.id, seconds: 12 });
		await wait(() => store.clips(job.id).length === 1, "manual clip retained");
		const capturePath = join(root, "jobs", job.id, "buffer", "capture.json");
		const identity = JSON.parse(readFileSync(capturePath, "utf8"));
		const actual = await nativeCaptureDriver.inspect(identity.pid);
		if (actual?.marker !== identity.marker || actual.started !== identity.started)
			throw Error("Recorder identity mismatch");
		process.kill(identity.pid, "SIGKILL");
		await wait(() => {
			const next = JSON.parse(readFileSync(capturePath, "utf8"));
			return next.pid !== identity.pid && next.state === "recording";
		}, "recorder recovery");
		await wait(
			() =>
				Number(
					(store.job(job.id)?.checkpoint.live as { videoClock?: number } | undefined)
						?.videoClock,
				) >
				live.videoClock + 1,
			"recovered recorder finalizes new footage",
		);
		const recovered = JSON.parse(readFileSync(capturePath, "utf8"));
		await action({ type: "stopLive", id: job.id });
		await wait(() => store.job(job.id)?.state === "succeeded", "finished recording");
		await wait(() => store.clips(job.id)[0]?.state === "succeeded", "rendered clip");
		const clip = store.clips(job.id)[0]!;
		const buffer = JSON.parse(
			readFileSync(join(root, "jobs", job.id, "buffer", "buffer.json"), "utf8"),
		) as { segments: { start: number; end: number }[] };
		const pieces = buffer.segments.filter(
			(piece) => piece.end > clip.start && piece.start < clip.end,
		);
		if (pieces.length < 2) throw Error("Manual clip did not cross a segment boundary");
		const finished = store.job(job.id);
		for (const [name, seconds] of [
			["before", 2],
			["after", 9],
		] as const)
			await run([
				fixture.tools.path("ffmpeg"),
				"-y",
				"-v",
				"error",
				"-ss",
				String(seconds),
				"-i",
				clip.file!,
				"-frames:v",
				"1",
				join(directory, `${name}.png`),
			]);
		await action({ type: "deleteJob", id: job.id });
		if (store.job(job.id)) throw Error("Delete failed");
		return {
			passed: true,
			live,
			clipId: clip.id,
			boundaryPieces: pieces.length,
			recorder: { killed: identity, recovered },
			finished: { state: finished?.state, stage: finished?.stage },
			rendered: { state: clip.state, start: clip.start, end: clip.end },
			deleted: true,
			frames: [join(directory, "before.png"), join(directory, "after.png")],
		};
	} finally {
		store.close();
	}
};
