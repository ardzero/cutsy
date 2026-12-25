// Starts the Release workflow on GitHub. Builds and signing happen in CI, never locally.
// Both channels release from `main`, like t3code: there is no release branch.
//   bun run release:nightly          -> nightly prerelease of main now
//                                       (an hourly schedule also ships new commits, at most every 6h)
//   bun run release:stable [bump]    -> vX.Y.Z of the commit the latest nightly shipped;
//                                       bump is patch (default), minor, or major
const CHANNELS = ["stable", "nightly"] as const;
const BUMPS = ["patch", "minor", "major"] as const;

const [channelArg, bumpArg = "patch"] = Bun.argv.slice(2);
const isChannel = (value: string | undefined): value is (typeof CHANNELS)[number] =>
	CHANNELS.some((channel) => channel === value);
const isBump = (value: string): value is (typeof BUMPS)[number] =>
	BUMPS.some((bump) => bump === value);

if (!isChannel(channelArg))
	throw new Error("Usage: bun scripts/release.ts <stable|nightly> [bump]");
if (!isBump(bumpArg)) throw new Error(`Bump must be one of: ${BUMPS.join(", ")}`);

const git = (...args: string[]) =>
	Bun.spawnSync(["git", ...args])
		.stdout.toString()
		.trim();

// CI builds what is on GitHub, so refuse when local main has unpushed or unpulled commits.
git("fetch", "--quiet", "origin", "main");
const local = git("rev-parse", "--verify", "--quiet", "refs/heads/main");
const remote = git("rev-parse", "refs/remotes/origin/main");
if (local && local !== remote)
	throw new Error("Local main differs from origin/main. Push or pull first.");

const run = Bun.spawnSync(
	[
		"gh",
		"workflow",
		"run",
		"release.yml",
		"--ref",
		"main",
		"-f",
		`channel=${channelArg}`,
		"-f",
		`bump=${bumpArg}`,
	],
	{ stdout: "inherit", stderr: "inherit" },
);
if (run.exitCode !== 0) process.exit(run.exitCode);

const repo = git("remote", "get-url", "origin").replace(/^.*github\.com[:/]|\.git$/g, "");
console.log(
	channelArg === "stable"
		? "Started stable release of the commit the latest nightly shipped."
		: `Started nightly release of main@${remote.slice(0, 7)}.`,
);
console.log(`Follow it: https://github.com/${repo}/actions/workflows/release.yml`);
