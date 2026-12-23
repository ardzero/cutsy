import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";

mkdirSync("native/out", { recursive: true });
mkdirSync("assets/tools", { recursive: true });

const isWin = process.platform === "win32";
const platform = `${process.platform}-${process.arch}`;
const binaryName = isWin ? "face-detector.exe" : "face-detector";
const output = `native/out/${binaryName}`;
const sources = [
	"native/face/main.cpp",
	"native/face/vendor/facedetectcnn.cpp",
	"native/face/vendor/facedetectcnn-model.cpp",
	"native/face/vendor/facedetectcnn-data.cpp",
];

const simdFlags =
	process.arch === "arm64"
		? ["-D_ENABLE_NEON"]
		: process.arch === "x64"
			? ["-D_ENABLE_AVX2", "-mavx2"]
			: [];

const compiler =
	Bun.which("clang++") ?? Bun.which("g++") ?? (isWin ? Bun.which("cl") : null);

if (!compiler) {
	if (process.platform === "darwin") throw new Error("C++ compiler not found");
	console.warn("Face detector build skipped: no C++ compiler (clang++/g++/cl) found");
	process.exit(0);
}

const isMsvc = isWin && /(?:^|[\\/])cl(?:\.exe)?$/i.test(compiler);
const command = isMsvc
	? [
			compiler,
			"/O2",
			"/EHsc",
			"/std:c++14",
			"/Inative/face/vendor",
			...(process.arch === "x64" ? ["/D_ENABLE_AVX2", "/arch:AVX2"] : []),
			...sources,
			`/Fe:${output}`,
		]
	: [
			compiler,
			"-O3",
			// MSVC's standard headers need C++14; the pinned macOS build stays on C++11.
			isWin ? "-std=c++14" : "-std=c++11",
			...simdFlags,
			"-I",
			"native/face/vendor",
			...sources,
			"-o",
			output,
		];

const result = Bun.spawnSync(command, { stdout: "inherit", stderr: "inherit" });
if (result.exitCode !== 0) throw new Error("Face detector build failed");

const bytes = await Bun.file(output).bytes();
const hash = createHash("sha256").update(bytes).digest("hex");
const manifest = (await Bun.file("assets/tool-manifest.json").json()) as {
	id: string;
	platform?: string;
	sha256: string;
}[];
const artifact = manifest.find(
	(a) => a.id === "face-detector" && (!a.platform || a.platform === platform),
);
if (artifact && artifact.sha256 !== hash)
	throw new Error(`Face detector differs from pinned manifest (${platform}): ${hash}`);
await Bun.write(`assets/tools/${binaryName}`, bytes);
