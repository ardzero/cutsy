# React + Tailwind + Vite Electrobun Template

A fast Electrobun desktop app template with React, Tailwind CSS, and Vite for hot module replacement (HMR).

## Getting Started

```bash
# Install dependencies
hutch run install

# Development without HMR (uses bundled assets)
hutch run dev

# Development with HMR (recommended)
hutch run dev:hmr

# Build for production
hutch run build:canary
```

## Releasing

Builds run in GitHub Actions (`.github/workflows/release.yml`), never locally. Push the branch and wait for CI to pass, then:

```bash
bun run release:nightly          # nightly branch -> rolling "nightly" prerelease (Electrobun canary channel)
bun run release:stable           # main -> vX.Y.Z, patch bump
bun run release:stable minor     # or: major
```

| Channel | Branch    | Release tag         | App updates from             | Icon                |
| ------- | --------- | ------------------- | ---------------------------- | ------------------- |
| stable  | `main`    | `vX.Y.Z` (latest)   | `/releases/latest/download`  | `icons/stable.svg`  |
| nightly | `nightly` | `nightly` (rolling) | `/releases/download/nightly` | `icons/nightly.svg` |

Versions come from git tags, so releases never commit to a branch. Electrobun builds a small binary patch against the previous release, so installed apps usually download KBs instead of the full bundle. Edit an icon SVG, then run `bun scripts/build-icons.ts`.

## How HMR Works

When you run `hutch run dev:hmr`:

1. **Vite dev server** starts on `http://localhost:5173` with HMR enabled
2. **Electrobun** starts with `CUTSY_HMR=1` and waits for the Vite server
3. The app loads from the Vite dev server instead of bundled assets
4. Changes to React components update instantly without full page reload

Changes in `src/bun/` or `src/worker/` still need a restart. If Vite is not reachable, the app falls back to the bundled UI.

When you run `hutch run dev` (without HMR):

1. Electrobun starts and loads from `views://mainview/index.html`
2. Vite rebuilds the bundled assets before Electrobun starts

## Project Structure

```
├── src/
│   ├── bun/
│   │   └── index.ts        # Main process (Electrobun/Bun)
│   └── mainview/
│       ├── App.tsx         # React app component
│       ├── main.tsx        # React entry point
│       ├── index.html      # HTML template
│       └── index.css       # Tailwind CSS
├── electrobun.config.ts    # Electrobun configuration
├── vite.config.ts          # Vite configuration
├── tailwind.config.js      # Tailwind configuration
└── package.json
```

## Customizing

- **React components**: Edit files in `src/mainview/`
- **Tailwind theme**: Edit `tailwind.config.js`
- **Vite settings**: Edit `vite.config.ts`
- **Window settings**: Edit `src/bun/index.ts`
- **App metadata**: Edit `electrobun.config.ts`

## Socials

- Website: [ardastroid.com](https://ardastroid.com)
- Email: [hello@ardastroid.com](mailto:hello@ardastroid.com)
- GitHub: [@ardzero](https://github.com/ardzero)

## License

[GPL-3.0](LICENSE)

Copyright (C) 2026 Ard Astroid / Farhan Ashhab Nur
