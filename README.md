# Cutsy

Turn VODs and livestreams from YouTube, Twitch and Kick into captioned vertical clips, locally. Download it at [cutsy.nexzen.sh](https://cutsy.nexzen.sh).

## Repo layout

A Bun workspace with two apps:

| Path           | What                                       | Stack                                      |
| -------------- | ------------------------------------------ | ------------------------------------------ |
| `apps/desktop` | The Cutsy desktop app                      | Electrobun, Bun, React, Tailwind CSS, Vite |
| `apps/web`     | The marketing site, docs and release notes | Astro (static), Tailwind CSS, Motion       |

## Getting started

```bash
bun install          # once, at the root

bun run dev          # desktop app window with hot reload (needs hutch)
bun run dev:browser  # desktop UI in the browser at http://localhost:5173
bun run dev:web      # marketing site at http://localhost:4321
bun run verify       # typecheck, lint, format and tests for both apps
```

Desktop development uses [Hutch](https://hutch.blackboard.sh) for the Electrobun devkit. From `apps/desktop`:

```bash
hutch run dev        # without HMR (bundled assets)
hutch run dev:hmr    # with Vite HMR
hutch run build:canary
```

## Releasing

Builds run in GitHub Actions (`.github/workflows/release.yml`), never locally. Both channels release from `main`: work happens on `dev` and lands on `main` through PRs. Once CI passes on `main`:

```bash
bun run release:nightly          # main -> rolling "nightly" prerelease (Electrobun canary channel)
bun run release:stable           # the commit the latest nightly shipped -> vX.Y.Z
bun run release:stable minor     # or: major
```

| Channel | Builds                        | Release tag         | App updates from             | Icon                             |
| ------- | ----------------------------- | ------------------- | ---------------------------- | -------------------------------- |
| nightly | head of `main`, hourly if new | `nightly` (rolling) | `/releases/download/nightly` | `apps/desktop/icons/nightly.svg` |
| stable  | the latest nightly's commit   | `vX.Y.Z` (latest)   | `/releases/latest/download`  | `apps/desktop/icons/stable.svg`  |

Versions come from git tags, so releases never commit to a branch. Electrobun builds a small binary patch against the previous release, so installed apps usually download KBs instead of the full bundle. Edit an icon SVG, then run `bun scripts/build-icons.ts` in `apps/desktop`.

The site deploys to Vercel with `apps/web` as the project's root directory. Set `GITHUB_TOKEN` there so `/whats-new` can read releases at build time, and redeploy after a release to show its notes.

## Socials

- Website: [ardastroid.com](https://ardastroid.com)
- Email: [hello@ardastroid.com](mailto:hello@ardastroid.com)
- GitHub: [@ardzero](https://github.com/ardzero)

## License

[GPL-3.0](LICENSE)

Copyright (C) 2026 Ard Astroid / Farhan Ashhab Nur
