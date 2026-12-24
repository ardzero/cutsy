// Starts the Release workflow on GitHub. Builds and signing happen in CI, never locally.
//   bun run release:nightly          -> nightly prerelease from the `nightly` branch now
//                                       (an hourly schedule also ships new commits, at most every 6h)
//   bun run release:stable [bump]    -> vX.Y.Z of the commit the latest nightly shipped, which must
//                                       already be on `main`; bump is patch (default), minor, or major
const CHANNELS = { stable: "main", nightly: "nightly" } as const;
const BUMPS = ["patch", "minor", "major"] as const;

type Channel = keyof typeof CHANNELS;

const [channelArg, bumpArg = "patch"] = Bun.argv.slice(2);
const isChannel = (value: string | undefined): value is Channel =>
	value !== undefined && value in CHANNELS;
const isBump = (value: string): value is (typeof BUMPS)[number] =>
	BUMPS.some((bump) => bump === value);

if (!isChannel(channelArg))
	throw new Error("Usage: bun scripts/release.ts <stable|nightly> [bump]");
if (!isBump(bumpArg)) throw new Error(`Bump must be one of: ${BUMPS.join(", ")}`);

const branch = CHANNELS[channelArg];
const git = (...args: string[]) =>
	Bun.spawnSync(["git", ...args])
		.stdout.toString()
		.trim();

// CI builds what is on GitHub, so refuse when the local branch has unpushed or unpulled commits.
// Full refs because the rolling `nightly` release tag shares the branch's name.
git("fetch", "--quiet", "origin", `refs/heads/${branch}:refs/remotes/origin/${branch}`);
const local = git("rev-parse", "--verify", "--quiet", `refs/heads/${branch}`);
const remote = git("rev-parse", `refs/remotes/origin/${branch}`);
if (local && local !== remote)
	throw new Error(`Local ${branch} differs from origin/${branch}. Push or pull first.`);

const run = Bun.spawnSync(
	[
		"gh",
		"workflow",
		"run",
		"release.yml",
		"--ref",
		branch,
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
		: `Started nightly release of ${branch}@${remote.slice(0, 7)}.`,
);
console.log(`Follow it: https://github.com/${repo}/actions/workflows/release.yml`);
