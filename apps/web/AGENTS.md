# Cutsy web

The marketing site for Cutsy at cutsy.nexzen.sh: the landing page, downloads, docs and release notes. It's a static Astro site built from Ard's bunestro template, without React. The desktop app lives in `../desktop`, and the repo's root `AGENTS.md` covers the monorepo.

## What makes it special?

### 1. Static and tiny

Every page pre-renders at build time. The only scripts are small Astro `<script>` blocks and Motion for reveals, so there are no islands to hydrate.

### 2. The app links here

The desktop app opens `/docs` and `/whats-new` (see `apps/desktop/src/shared/release.ts`). Keep those routes working. `/whats-new` reads GitHub releases at build time, so it needs a redeploy (and `GITHUB_TOKEN` on Vercel, to avoid GitHub's anonymous rate limit) to show a new release.

## A note from Ard

I like ambitious ideas, simple systems, and software that feels obvious. Do not preserve complexity just because it already exists. Do not introduce machinery because it looks architecturally impressive. Understand the real constraint, then fight for the smallest model that makes the correct behavior unsurprising.

Channel both "measure twice, cut once" and "yagni". Fight scope creep. Try to honor the dev's intent in both a minimal and realistic fashion. If you do not know the answer or do not understand something, say so, instead of guessing.

The rest of this document is meant to help you navigate the codebase and make changes effectively. Think of these instructions less as "hard rules", more as "good defaults". The developer's preferences should be able to override anything here.

## Hosting & resource constraints

- This is hosted on a Vercel Hobby account shared by multiple projects. Aim to minimize Vercel and external/DB resource usage (function invocations, runtime image optimization, fast data transfer, bandwidth) for every feature while maintaining a good UX and DX.
- Prefer static pre-rendering, build-time image optimization, caching, and small payloads over runtime server work unless a feature truly needs SSR.
- Guard against spam, DDoS, and abuse on any public endpoint or server-backed feature: never expose open proxies or unrestricted remote image optimization (strictly allowlist image domains if remote optimization is needed), validate and bound request inputs/sizes, and put rate limiting or bot protection on any API or form route that triggers functions, emails, or DB writes.

## Verifying

- Before handing back or pushing, run `bun run verify` (runs `oxfmt --check`, `oxlint`, and `astro sync && bun check`). Use `bun run verify:changed` for a faster loop while iterating (format and lint only the changed files).
- Run `bun run check:unused` (knip) after removing or moving code.
- Run `bun run build` when changing Astro config, dependencies, layouts, pages, or assets.
- Auto-fix formatting and lint with `bun run format` and `bun run lint:fix`.
- Start the dev server with `bun run dev --background`. Use `bun run astro dev status`, `logs` and `stop` to check, read and stop it (they only touch this project's server). Restart it after `bun add`, or pages fail with `504 Outdated Optimize Dep`.
- For UI changes, look before you hand back: with the dev server running, `bun run shot /route` saves mobile and desktop screenshots to `.shots/` and prints the HTTP status and any console or hydration errors. Read the images, fix what's off, then shoot again. Add `--dark` for dark mode and `--base` for another port.

## Astro gotchas

- `<ClientRouter />` is on, so a page `<script>` runs once per visit, not once per navigation. Put setup that touches page elements (observers, listeners, animations) inside `document.addEventListener("astro:page-load", ...)`.
- This site has no React. Use an Astro component with a small `<script>` for interactivity.
- Invalid HTML nesting (`<p>` or `<div>` inside `<p>`, a link inside a link) makes the browser rewrite the DOM, which breaks hydration. `bun run shot` reports these errors.

## Assets and media

- Put images in `src/assets/` and render them with `Img.astro`, so they're optimized at build time. Download remote images into the repo instead of hotlinking them or optimizing them at runtime. `public/` is served as is.
- Keep each committed image under ~500 KB and each video under ~5 MB. Re-encode video to 720p AV1 with an H.264 fallback: `ffmpeg -i in.mp4 -vf scale=-2:720 -an -c:v libsvtav1 -crf 35 out.webm` and `ffmpeg -i in.mp4 -vf scale=-2:720 -an -c:v libx264 -crf 28 -preset slow -movflags +faststart out.mp4`.

## Upgrades

- Don't bump major versions (Astro, React, Tailwind) or swap libraries unless the developer asks. Put each upgrade in its own commit so it can be reverted alone.

## Pull requests

- Never make a PR unless the developer explicitly asks you to do so.
- Conventional commit titles, plain language: `fix(palette): new searches no longer spike CPU`.
- Body: the problem in a sentence or two, then how you fixed it. In Verification, list your proof (including perf charts or captures).
- UI changes need before/after images; motion or timing needs a short video. Upload PR evidence to GitHub, never commit PR-only screenshots or assets.
- When babysitting: call `watch_pull_request` and end your turn. Do not poll or sleep. Verify each bot finding against the source, fix real ones, dismiss false positives with a written reason. Stay quiet when nothing is new; stop when bots are green on the latest commit.
- Do not commit implementation plans, research notes, or agent scratch files (keep temporary material outside the worktree).

## Where code lives

- `src/pages/` holds Astro routes.
- `src/components/utils/` holds reusable Astro utilities; `src/components/home/` holds the landing page sections.
- `src/lib/data/siteData.ts` holds site metadata, icons, social defaults, nav and footer links, and the download URLs. Use this when editing site-wide metadata/ogimage.
- `src/lib/releases.ts` reads GitHub releases at build time for `/whats-new` and the hero badge.
- `src/assets/screenshots/` holds app screenshots, captured from the real app.
- `src/assets/fonts/` holds local custom font files; run `bun run setup:fonts` to auto-configure.
- `scripts/` holds local dev-only scripts that devs run locally or at build time only once.

## Taste

- Use `bun` as the package manager and `bun check` for typechecking.
- Inferred types over redundant annotations. `any` is the enemy (`typescript/no-explicit-any` enforces this).
- Follow the DRY principle (Don't Repeat Yourself).
- Use early returns to keep control flow flat.
- Use descriptive variable and function/const names.
- Prefer `const` arrow functions (`const toggle = () =>`) and name event handlers with a `handle` prefix (`handleClick`, `handleKeyDown`).
- Style with Tailwind classes. Custom `.astro` components should accept a `className?: string` prop (matching React) and merge it onto the element with `class={cn("...", className)}`.
- Never replace `src/styles/global.css` wholesale. Edit theme variables in place, and put custom CSS in a separate file under `src/styles/` imported from the layout.
- Motion runs without React here: import `animate` and `inView` from `"motion"`. Mark elements with `data-reveal` (and a parent with `data-reveal-group` to stagger) instead of writing new animation code.
- Build accessibility in by default (`aria-label`, keyboard handlers, focusable controls where not already handled by the headless ui).
- Skip comments that restate the code. Write a short comment only for a constraint, quirk, or non-obvious invariant.
- Fonts are loaded via Astro's Fonts API (`astro.config.mjs` + `<Font />` in `src/layouts/Layout.astro`) and wired to `--font-*` tokens in `src/styles/global.css`. Drop local font files into `src/assets/fonts/` and run `bun run setup:fonts` to configure them interactively.
- Icons are Solar Bold Duotone paths in `src/lib/data/icons.json`, rendered by `Icon.astro`. Copy new ones from `apps/desktop/assets/icons.json` so the site and the app match.
- If a rule here fights the task in front of you, say so loudly and get sign-off before breaking it.

## Using reference GitHub repo links

When the user provides a GitHub repo link as a reference, you may clone it inside `./.ref/` without Git metadata so there is no Git conflict with this repo. Analyze the relevant code thoroughly, and do not run code inside `./.ref/` unless explicitly asked.
