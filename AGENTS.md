# Cutsy

Cutsy is a local-first desktop app built with Electrobun, Bun, React, Tailwind CSS v4, and Vercel's `@ui-sdk/react`. It turns VODs and livestreams from YouTube, Twitch, and Kick into vertical clips with local speech recognition, AI moment selection, caption rendering, creator tracking, and campaign workflows.

## Monorepo

This repo is a Bun workspace with two apps and no shared package until something is actually shared:

- `apps/desktop` is the Electrobun app. Everything below is about it unless it says otherwise.
- `apps/web` is the static Astro marketing site at cutsy.nexzen.sh. It has its own `AGENTS.md`; read it before working there.

Run `bun install` at the root. Root scripts call into the apps (`bun run dev`, `bun run dev:web`, `bun run verify`), or use `bun run --cwd apps/<app> <script>`. CI runs the root `verify`; the release workflow builds and verifies only `apps/desktop`.

## What makes Cutsy special?

### 1. Local-first desktop architecture

Cutsy runs media processing, SQLite persistence, speech recognition, and background workers locally inside Electrobun and Bun rather than depending on a hosted backend. Keep I/O, process lifecycles, and cancellations clean so the app stays responsive and leaves no orphaned native processes.

### 2. Typed end-to-end boundaries

Shared Zod schemas and Electrobun RPC contracts live in `apps/desktop/src/shared/`. Keep main-process, worker, and renderer communication strictly typed and validated at boundaries instead of passing loose payloads around.

## A note from Ard

I like ambitious ideas, simple systems, and software that feels obvious. Do not preserve complexity just because it already exists. Do not introduce machinery because it looks architecturally impressive. Understand the real constraint, then fight for the smallest model that makes the correct behavior unsurprising.

Channel both "measure twice, cut once" and "yagni". Fight scope creep. Try to honor the dev's intent in both a minimal and realistic fashion. If you do not know the answer or do not understand something, say so, instead of guessing.

The rest of this document is meant to help you navigate the codebase and make changes effectively. Think of these instructions less as "hard rules", more as "good defaults". The developer's preferences should be able to override anything here.

## Easy ways to break things here

1. **Overwriting `apps/desktop/src/mainview/index.css`.** Never replace `index.css` wholesale. Edit theme variables in place, and put custom CSS in `apps/desktop/src/mainview/styles/custom.css`.
2. **Drifting RPC contracts.** When changing a backend action or payload, update `src/shared/rpc.ts` (and its schemas), `src/bun/index.ts`, and `src/mainview/lib/api.ts` in `apps/desktop` together.
3. **Missing surfaces or reverse states.** Before calling UI work done, check every entry point (screens, modals, command palette, sidebar) and reverse states (enable/disable, open/close, discard/save, light/dark themes). A one-way door is a bug.
4. **Leaking processes or timers.** Respect `AbortSignal` in backend tasks and ensure spawned processes and watchers shut down cleanly on stop or quit.

## Verifying

- Before handing back or pushing, run `bun run verify` at the root (runs each app's `verify`; for the desktop that's `check`, `lint`, `format:check`, `test`, and `test:ui`).
- Auto-fix formatting and lint with `bun run format` and `bun run lint:fix` inside the app you changed.
- Run `bun scripts/build.ts` (or `hutch run build`) in `apps/desktop` when changing Electrobun config, entrypoints, dependencies, or native assets.
- Add tests to `apps/desktop/tests/` (backend with `bun:test`) or `apps/desktop/tests/ui/` (frontend with Vitest) only for real user-facing behavior or non-trivial regressions. Skip smoke tests and standalone test files for tiny fixes.

## Releasing

- Both channels release from `main`; there is no release branch. Day-to-day work happens on `dev` and lands on `main` through PRs.
- Nightlies ship automatically: an hourly schedule builds `origin/main` when it has new commits and the last nightly is 6+ hours old. `bun run release:nightly` ships one now.
- `bun run release:stable [patch|minor|major]` rebuilds the exact commit the latest nightly shipped, so stable only ships what nightly users already ran.
- Both only trigger CI. The release runs `verify` beside the builds and publishes only if both pass. Only release when the developer asks.

## Pull requests

- Never make a PR unless the developer explicitly asks you to do so.
- Conventional commit titles, plain language: `fix(editor): keep caption timing aligned after trim`.
- Body: the problem in a sentence or two, then how you fixed it. In Verification, list your proof.
- UI changes need before/after images; motion or timing needs a short video. Upload PR evidence to GitHub, never commit PR-only screenshots or assets.
- When babysitting: call `watch_pull_request` and end your turn. Do not poll or sleep. Verify each bot finding against the source, fix real ones, dismiss false positives with a written reason. Stay quiet when nothing is new; stop when bots are green on the latest commit.
- Do not commit implementation plans, research notes, or agent scratch files (keep temporary material outside the worktree).

## Where code lives

Desktop paths are relative to `apps/desktop`.

- `src/bun/` is the Electrobun/Bun main process (`src/bun/backend/` has core services); `src/worker/` runs as a separate background worker process.
- `src/shared/rpc.ts` (and sibling Zod schemas) defines the typed RPC boundary between main and renderer.
- `src/mainview/ui/` owns base UI primitives wrapping `@ui-sdk/react`; custom CSS goes in `src/mainview/styles/custom.css`.
- `tests/` uses `bun:test` for backend suites, `tests/ui/` uses Vitest for React UI suites, and `tests/fixtures/` holds frozen reference fixtures.
- `native/` holds native macOS helper sources.

## Taste

- Use `bun` as the package manager, `bun check` for typechecking, `oxlint` for linting, and `oxfmt` for formatting.
- Inferred types over redundant annotations. `any` is the enemy (`typescript/no-explicit-any` enforces this).
- Follow the DRY principle (Don't Repeat Yourself).
- Use early returns to keep control flow flat.
- Use descriptive variable and function/const names.
- Prefer `const` arrow functions (`const toggle = () =>`) and name event handlers with a `handle` prefix (`handleClick`, `handleKeyDown`).
- Style with Tailwind classes. Keep `src/mainview/ui/` owning base primitive styles instead of restyling controls from scratch at call sites.
- Avoid `useEffect` and `useLayoutEffect` unless syncing with an external system. Derive state in render, act in handlers, or justify any remaining effect with `// oxlint-disable-next-line cutsy/no-unreasoned-state-sync -- <why>` (`cutsy/no-unreasoned-state-sync` enforces this).
- When using Motion, import from `"motion/react"`.
- Build accessibility in by default (`aria-label`, keyboard handlers, focusable controls where not already handled by `@ui-sdk/react`).
- Skip comments that restate the code. Write a short comment only for a constraint, quirk, or non-obvious invariant.
- If a rule here fights the task in front of you, say so loudly and get a human sign-off before breaking it.

## ui-sdk

Before using `ui-sdk`, follow the `ui-sdk` skill if it is installed, and read `apps/desktop/node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `apps/desktop/node_modules/@ui-sdk/react/docs/core.md` by heading and read `apps/desktop/node_modules/@ui-sdk/react/docs/rendering.md`.

## Using reference GitHub repo links

When the user provides a GitHub repo link as a reference, you may clone it inside `./.ref/` without Git metadata so there is no Git conflict with this repo. Analyze the relevant code thoroughly, and do not run code inside `./.ref/` unless explicitly asked.
