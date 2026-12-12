# Backend handoff

- UI implementation and review on `pc` are tracked in [UI progress](ui-progress.md). The backend verification below predates that work.
- Live retention now votes local speech words against the live transcript (90-second search, four votes, one-second cluster), persists clock drift, and retries the cut once when the moment is outside the measured source.
- Incoming picture waits up to 150 seconds, stopping after 20 seconds without progress. Missing ASR falls back to the piece-clock estimate; real-stream drift accuracy remains unverified.
- Manual live clips use `describeClip` with manual fallback behavior. Explicit hook/description settings win. Tests mock AI.
- Six delayed recovery rounds, finish-old-before-fresh fallback, durable short-failure exhaustion and newest-six verdict history remain implemented.
- All five Python fixture helpers are deleted. JSON fixtures were generated once from the frozen reference and remain as data; no tracked Python files remain. `looseBool` is a name-only change.
- Repository formatting uses the existing Prettier style. Generated/ignored outputs and installed skills/instructions are excluded.

## Verification

- The original backend handoff passed 341 backend tests, 12 UI tests, typecheck, formatting and the production build.
- Real content: dev import of cached video, range 120 to 240 seconds, local ASR, mocked AI and clip render passed. No new real-service requests.
- Dev import evidence: `/private/tmp/cutsy-ui-review/run-X0Sptu/report.json`; shutdown left zero owned survivors.
- Growing local HLS: automatic clipping/rendering and graceful owned-process shutdown passed, with speech and judges mocked.
- HLS evidence: `/private/tmp/cutsy-ui-review/run-zMXNOU/report.json`; zero owned survivors.
- One stable build/launch passed: cached-video import, local ASR, mocked AI, clip render and clean exit. Evidence: `/private/tmp/cutsy-ui-review/run-wdCrGs/report.json`; zero owned survivors.
- Fixture-only: clock voting/drift retry, provider chat parsing/reconnect, AI/provider protocols, recovery failure sequences, discovery and campaign integrations.
- Known limits: native Kick/YouTube chat and real-stream automatic selection accuracy are unverified. Remote daemons, multi-user capacity and remote ASR are outside scope. Posting remains deferred.
- Build warning: macOS icon source is missing. Physical Command-Q, signing and distribution are unverified.

## UI RPC map

- Shared: `snapshot`, `mediaUrl`, `changed` event; typed contracts live in `src/shared/rpc.ts` and its imported schemas.
- Import: `action` pickImportFiles/discardImportFile/previewImportUrl/importBatch/importFiles/importUrl; `videoAnalysis`.
- Library/editor: `action` job/clip lifecycle, saveClip/manualClip/exportClips; `jobs` text/postText/render/duplicate/spoken/sources/queue/restyle; `clipDescription`.
- Styles: `templateCatalog`, `templateMutation`, `action` template sample/preview actions.
- Creators/live: `creator`, `profile`, `campaign`; `action` startLive/clipLast/clipLive/stopLive/liveState.
- Discovery: `discovery`. Settings/tools: `action` saveSettings/saveAI/saveSecret and tool actions; `maintenance` usage/notices/storage/updates/alerts.
- UI work should connect these contracts screen by screen. Posting/OAuth/scheduling UI stays disabled; do not infer completion from existing navigation.
