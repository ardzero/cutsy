# Decisions

2026-12-01: User approved implementation after upfront research and questions.

- Freeze behavior to reference `9bfd8818ed2399b580c5a0d499a5288d94afe7b9` single-user local mode. No accounts/admin/email/marketing/Docker/Postgres/remote ASR.
- Cutsy identifier `com.ardzero.cutsy`, Apple Silicon macOS first. Source https://github.com/ardzero/cutsy. GPL-3.0-only.
- Video-first workspace adapted from reference workflows with Glassrune styling, Sora, no small labels. Controls/labels at least 15px, secondary readable text at least 14px; no tiny uppercase labels.
- BYO stable HTTPS tunnel: only callbacks and expiring media routes. Never deploy, expose publicly, post, send alerts, publish releases, push or spend money during development.
- Closing the window keeps app jobs alive. Explicit Quit stops gracefully; restart reconciles incomplete jobs. No login or wake helper.
- Download standalone yt-dlp and pinned Deno for EJS. No Python backend, pip or Python installation. Native sherpa-onnx and ffmpeg run outside UI/main event loop.
- Store workspace in ~/Library/Application Support/com.ardzero.cutsy by default, support migration, notifications opt-in, prevent idle sleep only during work, no mic/camera/screen/browser-cookie access.
- Preserve reference language behavior, not extra local speech models. Use fixtures for external credentials; real integrations configured by user at handoff.
- Keep test evidence honest: fixture-verified is distinct from live-service verified. Public TikTok posting restricted by platform eligibility. Unaudited YouTube private-only warning remains visible.
- New reversible decisions are logged here without further approval requests.

2026-12-01: User changed UI direction through the briefing thread. This supersedes the original redesign requirement and subsequent editorial/density/layout suggestions. Match frozen reference web/index.html UI 1:1 for all in-scope screens, except Sora UI typography, Glassrune black/white monochrome translucency, Cutsy branding, and native window chrome. Preserve sidebar collapse and relevant shortcuts, readable text minimums, ui-sdk behavior/accessibility, and functional dialog/thumbnail/count fixes. Preserve backend work and history. Build screen-by-screen with reference and packaged screenshots at equal viewport sizes. No orange accent. The prior video-first redesign is retained in earlier commits for traceability, not the target UI.

2026-12-01: Port shell and All videos from frozen upstream CSS and static SVG paths. The earlier component styles are temporarily retained in a lower-priority legacy cascade layer while each screen is migrated. Unimplemented navigation remains visible but disabled with an explicit explanation; these are unfinished milestones, not completed screens. Keep transcript/caption colors distinct from the monochrome UI. Reference-only Python environment stays outside this repository and the shipped application.

2026-12-01: Review caught insufficient packaged assertions: containment alone allowed a left-aligned dialog. The shared dialog now has explicit fixed centering and header/body/footer rules; regression checks assert horizontal center within 2px as well as bounds at every size. Theme checks use a canvas color resolver against the declared base surface for normal/focus button text; disabled controls are reported separately. This is not proof of native vibrancy or hover/pressed contrast over arbitrary video. Running Glassrune settings differ from its source defaults (dark translucency 44, light 100); no reference settings were changed.

### 2026-12-01: speech model and chunk fidelity

Use reference's exact pinned Arabic transducer conversion, not CTC. The upstream
model card and conversion README both declare CC-BY-4.0; SHA-256 matches the
frozen reference. The real archive installs through Tools and contains encoder,
decoder and joiner int8 files. Arabic speech accuracy remains unverified.

Port 12 to 24 second quiet-boundary chunks using streaming 50 ms PCM frames,
rather than retaining full video audio in memory. Native CLI processes unload
models after each chunk; persistent Python recognizer pools are intentionally
replaced by process isolation. Loudness and quiet-boundary analysis currently
perform separate streamed decodes, a performance tradeoff to revisit without
changing observable results. Checkpoint boundaries are actual completed chunks.

### 2026-12-01: live Gemini structured-output serving limits

User confirmed the throwaway project has free-tier access without a billing card.
Gemini 2.5 Flash Lite was listed but generation returned 404; 3.1 Flash Lite
answered. Packaged live picking and audio listening succeeded after 503/400
fallbacks. A separate synthetic schema diagnostic isolated the 400: large
`maxItems`/`maxLength` bounds exceed Gemini's grammar state budget. Strip serving
constraints from Gemini's schema guidance only; retain the original Zod schema
and enforce every bound locally. Mocked-fetch regression checks reject output
that violates those original constraints. Other protocols retain their schemas.

Live smoke runs opt in explicitly, use isolated temporary data, permit only
Google's HTTPS origin, disable redirects, allow at most six requests and latch
closed after any quota/billing response. The runner restores configuration,
removes its exact temporary Keychain value and closes its own packaged app.
No real user media is sent. Dedicated AI word timing remains unimplemented.

### 2026-12-01: overlapping word intervals follow the frozen reference

reference `brain._place` only makes start times nondecreasing and enforces a 50 ms
minimum duration. It deliberately retains overlapping anchored intervals; it
never clamps a word end to the next start. The local `_words` 120 ms token tail
can produce these overlaps. A Python-generated `_place` regression fixture with
"I / don't / wish" overlapping intervals confirms the TS port matches. Keep this
behavior rather than silently changing caption timing policy.

### 2026-12-01: import options and dialog scrolling

Port reference's option groups and copy with ui-sdk NumberInput, Checkbox, Field,
Textarea and Select. UI labels stay at 15 px; range-pill padding is reduced so
Sora labels and start/end placeholders remain readable without shrinking text.
Manual text follows upstream Unicode cleanup and preserves links and mentions.
Native step controls clamp to upstream limits; typed RPC rejects invalid option
values rather than silently clamping them.

Dialog overflow must be `clip`, not `hidden`: WebKit can programmatically scroll
an overflow-hidden container when focusing a deeply nested select. This moved
both the header and footer despite correct outer bounds. The shared frame now
clips its chrome and scrolls only its body. Packaged tests open every import
select with keyboard events including their physical code, assert nonzero popup
bounds, then verify that the title/footer and container scroll position stay
fixed across resizing. Earlier zero-size hidden popup measurements are not valid
evidence and have been replaced by the open-popup assertions.

### 2026-12-01: native shutdown and test launchers

SIGTERM now shares the explicit Quit path: stop the worker, stop UI timers and
verification, wait up to five seconds, then call Electrobun's native quit API.
Exiting only the Bun backend left native hosts behind. A LaunchServices launch
with isolated fixture data then SIGTERM through this shared path exited both
owned native processes; /private/tmp/cutsy-ui-review/quit-report.json records it.
This does not verify the physical Command-Q accelerator. Direct self-extractor
launches from test scripts can retain an outer launcher; the test driver must
terminate and reap its own child after shutdown. Old unused test launchers were
closed, with no unrelated process or user data touched.

## Caption cut boundary

Rendering deliberately differs from the reference start-only filter: word ends are clamped to the clip end, and words starting in the final 0.05 seconds are omitted. Stored transcription timing remains unchanged.
