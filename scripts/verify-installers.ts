import { copyFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Tools, loadManifest } from "../src/bun/backend/tools";
import { run } from "../src/bun/backend/process";
const root = process.env.CUTSY_VERIFY_ROOT ?? "/private/tmp/cutsy-production-check";
const store = new Store(root);
const tools = new Tools(store, await loadManifest(resolve("assets/tool-manifest.json")));
for (const id of [
	"ffmpeg",
	"ffprobe",
	"sherpa",
	"speech-en",
	"speech-ar",
	"yt-dlp",
	"deno",
]) {
	if (tools.status()[id]) continue;
	const cached: Record<string, string> = {
		"speech-ar": "/private/tmp/cutsy-arabic-model.tar.bz2",
		sherpa: "/private/tmp/cutsy-native-probe/tools/sherpa.tar.bz2",
		"speech-en": "/private/tmp/cutsy-native-probe/tools/model.tar.bz2",
		"yt-dlp": "/private/tmp/cutsy-native-probe/tools/yt-dlp",
	};
	if (cached[id]) copyFileSync(cached[id]!, join(root, "tmp", `${id}.part`));
	await tools.install(id);
	console.log(`${id}: installed through verified installer`);
}
mkdirSync(join(root, "fonts"), { recursive: true });
for await (const font of new Bun.Glob("*.ttf").scan("assets/fonts"))
	copyFileSync(join("assets/fonts", font), join(root, "fonts", font));
const version = await run([tools.path("ffmpeg"), "-version"]);
if (version.stdout.includes("--enable-nonfree")) throw new Error("Nonfree ffmpeg");
console.log(version.stdout.split("\n")[0]);
store.close();
