# Cutsy preflight research

Date: 2026-12-01. Research only. Implementation awaits the user's answers and explicit go-ahead.

## References

- reference cloned outside this repository at `/private/tmp/cutsy-reference-reference`, commit `9bfd8818ed2399b580c5a0d499a5288d94afe7b9`.
- Glassrune checkout read-only: `/Users/farhanashhabnur/programming/side_projects/glassrune`.
- Reviewed Glassrune App.css, light/dark theme JSON, theme.ts, native window_effects.m, config, notices and main process integration.
- Launched Glassrune through computer use. Native window appeared, but its content was blank. Full visual comparison is not verified.
- Read reference ai.py, brain.py and usage.py; inspected reference module inventory, tests, README, accounts, campaign, speech, capture and rendering-related interfaces. Full feature-by-feature inventory remains for docs/parity.md after go-ahead.

## Packaged native experiment

Throwaway project: `/private/tmp/cutsy-native-probe`, same Hutch 0.30.0 / Electrobun 2.0.7 bootstrap. Build command `hutch electrobun build --env=stable` passed. Launched its packaged macOS launcher. This self-extracting launcher installed a probe app under the probe identifier `dev.ardzero.cutsy.probe`. No production Cutsy code changed.

Evidence: `/private/tmp/cutsy-native-probe/results.json` and `playback.json`.

- ffmpeg-full 9.0.2 from Homebrew: libass caption filter, libx264 and h264_videotoolbox each encoded 72 frames of a synthetic 360x640 fixture; exit 0. Build configuration enables GPL/version3, libass, x264 and VideoToolbox and does not enable nonfree. This is a host-tool feasibility check, not validation of a redistributable standalone bundle or its corresponding-source delivery.
- Default Homebrew ffmpeg lacks libass. Do not silently pick it for rendering.
- Keychain via Bun.secrets in packaged main process: synthetic value saved, retrieved identically, deleted, absent afterward. Never read user secrets.
- sherpa-onnx 2.0.3 macOS ARM64 shared no-TTS CLI: official archive SHA-256 `611aee84500fbc8a1295c05c15afeefa74380602ddc1a212e8a703cfe76981fd`, matched release digest. Parakeet TDT v2 int8 with its included 7.435s test WAV: exit 0, 48 aligned tokens/timestamps/durations. Grouping on leading spaces produced 23 monotonic words. Its JSON `words` array was empty, so use token grouping, not that field. Arabic and long-file chunk offsets remain untested.
- Standalone yt-dlp_macos 2026.11.23 starts in packaged process, exit 0. No Python installation needed; this official standalone executable internally bundles its own interpreter. No Python application backend or pip dependencies are proposed.
- WebKit local video through loopback media endpoint: readyState 4, width 360, currentTime advanced to 1.855s. Seeking/ranges, production authentication and views:// origin integration remain to verify.
- Separate metadata-only public YouTube extraction: old yt-dlp test video unavailable. Retry against `jNQXAC9IVRw` with explicit Bun runtime succeeded, 25 formats, exit 0. No media downloaded and no cookies used. Bun 1.4.4 emitted an unsupported-version warning; upstream supports Bun only through 1.3.14 and deprecates Bun. Propose pinned Deno helper solely for yt-dlp EJS, subject to upfront answer. Twitch/Kick and live streams remain unverified.

## AI assessment for later architecture decision

reference has 17 provider IDs but only three wire formats: Gemini generateContent, OpenAI-compatible chat/completions and Anthropic messages. Includes custom endpoints, no-key local models, discovery/filter/rank/probe caching, key tests, Gemma plain-JSON retry on 400/422, OpenAI parameter stripping, unexpected SSE/tool-call recovery, Gemini audio/image/thinking and Interactions word annotations. brain.py supplies 3 attempts, Retry-After/daily-limit policy, ordered fallback, purpose tracking and unreadable-answer accounting. usage.py stores calls/tokens by day, purpose, creator and video.

AI SDK supports direct Google and OpenAI-compatible providers without a required Gateway, and current docs include Interactions. No basis to reject it on required hosting or price. However discovery/probes, exact wire compatibility retries and usage/error semantics would still require custom code, including special timing endpoint handling. Provisional preference: small typed fetch adapter behind one internal interface, because criterion 3 (clearly less maintenance than the small three-protocol port) is not established. Record each criterion and evidence in docs/architecture.md after go-ahead. Never claim SDK lacks all Interactions support.

## Scope and external constraints

- Local downloadable reference speech models: English Parakeet and Arabic FastConformer. Caption language choices include Roman Urdu/Hindi, English, Urdu script, Hindi script, Spanish, Portuguese, French, German, Italian, Indonesian and Turkish. Additional translation/Latin-language behavior is in brain.py. Keep spoken-language coverage distinct from caption translation coverage.
- Campaigns include public Content Rewards discovery, manual briefs/rules, creator assignments, logos and automatic posting rules. No joining or spending on external campaigns.
- Reference local capture uses ffmpeg children; remote recorder/remote ASR/server/admin/accounts are excluded. Local restart and orphan reconciliation need explicit design.
- Instagram media must be publicly reachable for fetching. Proposed BYO stable HTTPS tunnel exposing only OAuth callback and short-lived unguessable clip routes, never local RPC/files/settings. Alternative BYO relay plus expiring object storage. No deployment or public exposure during development.
- TikTok Direct Post guidelines prohibit private utility uploaders from acceptable approved use, impose private-only unaudited posting, and require user-controlled sharing UX. Implement API adapters/mocks and honest restrictions; do not promise approved public unattended posting.
- YouTube unaudited API upload restriction must be prominently displayed per task, along with current provider errors and quotas.
- Sora upstream copyright 2019 The Sora Project Authors, SIL OFL 1.1; bundle unchanged font and OFL. reference MIT copyright 2026 reference contributors. Glassrune and Writer Computer GPL notices must be preserved. Caption fonts, Fluent emoji, YuNet, speech models, native dependencies and final ffmpeg build each need artifact-specific notice/checksum/source review before shipping.

Sources:

- See NOTICE for the frozen reference source.
- https://ai-sdk.dev/providers/ai-sdk-providers/google
- https://ai-sdk.dev/providers/openai-compatible-providers
- https://developers.tiktok.com/docs/en/content-sharing-guidelines
- https://developers.tiktok.com/docs/en/login-kit-overview
- https://developers.facebook.com/documentation/instagram-platform/content-publishing
- https://developers.google.com/youtube/v3/docs/videos/insert
- https://github.com/yt-dlp/yt-dlp/wiki/EJS
- https://raw.githubusercontent.com/google/fonts/main/ofl/sora/OFL.txt
