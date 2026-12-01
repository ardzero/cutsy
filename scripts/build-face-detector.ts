import { mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
mkdirSync("native/out", { recursive: true });
mkdirSync("assets/tools", { recursive: true });
const command = [
	"clang++",
	"-O3",
	"-std=c++11",
	"-D_ENABLE_NEON",
	"-I",
	"native/face/vendor",
	"native/face/main.cpp",
	"native/face/vendor/facedetectcnn.cpp",
	"native/face/vendor/facedetectcnn-model.cpp",
	"native/face/vendor/facedetectcnn-data.cpp",
	"-o",
	"native/out/face-detector",
];
const result = Bun.spawnSync(command, { stdout: "inherit", stderr: "inherit" });
if (result.exitCode !== 0) throw new Error("Face detector build failed");
const bytes = await Bun.file("native/out/face-detector").bytes();
const hash = createHash("sha256").update(bytes).digest("hex");
const manifest = await Bun.file("assets/tool-manifest.json").json();
const artifact = manifest.find((a: { id: string }) => a.id === "face-detector");
if (!artifact || artifact.sha256 !== hash)
	throw new Error(`Face detector differs from pinned manifest: ${hash}`);
await Bun.write("assets/tools/face-detector", bytes);
