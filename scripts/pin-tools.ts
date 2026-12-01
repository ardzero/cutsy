import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import type { Artifact } from "../src/bun/backend/tools";
const artifacts: Artifact[] = [];
async function release(
	repo: string,
	name: RegExp,
	id: string,
	archive: Artifact["archive"],
	entry: (name: string) => string,
	license: string,
) {
	const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`);
	if (!r.ok) throw new Error(`${repo}: ${r.status}`);
	const d = (await r.json()) as {
		tag_name: string;
		assets: { name: string; browser_download_url: string; digest: string | null }[];
	};
	const a = d.assets.find((a) => name.test(a.name));
	if (!a) throw new Error(`No ${id} asset`);
	let hash = a.digest?.replace("sha256:", "");
	if (!hash) {
		const bytes = await (await fetch(a.browser_download_url)).arrayBuffer();
		hash = createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
	}
	artifacts.push({
		id,
		version: d.tag_name,
		url: a.browser_download_url,
		sha256: hash,
		archive,
		entry: entry(a.name),
		license,
		source: `https://github.com/${repo}/tree/${d.tag_name}`,
	});
}
await release(
	"k2-fsa/sherpa-onnx",
	/^sherpa-onnx-.*-osx-arm64-shared-no-tts.tar.bz2$/,
	"sherpa",
	"tar.bz2",
	(n) => n.replace(".tar.bz2", "") + "/bin/sherpa-onnx-offline",
	"Apache-2.0",
);
await release(
	"yt-dlp/yt-dlp",
	/^yt-dlp_macos$/,
	"yt-dlp",
	"raw",
	() => "yt-dlp",
	"Unlicense; bundled dependencies have separate licenses",
);
await release(
	"denoland/deno",
	/^deno-aarch64-apple-darwin.zip$/,
	"deno",
	"zip",
	() => "deno",
	"MIT",
);
const modelName = "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8";
const modelPath = "/private/tmp/cutsy-native-probe/tools/model.tar.bz2";
artifacts.push({
	id: "speech-en",
	version: "parakeet-tdt-v2-int8-2026-11-07",
	url: `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${modelName}.tar.bz2`,
	sha256: createHash("sha256")
		.update(await Bun.file(modelPath).bytes())
		.digest("hex"),
	archive: "tar.bz2",
	entry: modelName + "/tokens.txt",
	license: "CC-BY-4.0",
	source: "https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2",
});
mkdirSync("assets", { recursive: true });
await Bun.write("assets/tool-manifest.json", JSON.stringify(artifacts, null, 2) + "\n");
console.log(artifacts.map((a) => ({ id: a.id, version: a.version, sha256: a.sha256 })));
