# Cutsy architecture

## Boundaries

React 19 + ui-sdk + Tailwind v4 webview owns presentation, playback and editing state. Electrobun Bun process owns typed RPC, native dialogs, Keychain, SQLite and lifecycle. A separate Bun worker process runs the durable pipeline and native subprocesses. No Python backend or external backend service. SQLite WAL, foreign keys, transactionally claimed jobs and checkpoints support restart recovery. Worker subprocesses have bounded output, cancellation, timeouts and process-group termination.

Modules: shared schemas/RPC; backend store, jobs, AI, media, speech, render, tools/downloads, live, discovery, campaigns, social OAuth/posting, storage, notifications, updates; platform-specific macOS vibrancy and shell integration.

## Data model

SQLite tables: settings (nonsecret JSON), entities (creators/templates/campaigns/accounts with versioned schema), jobs (source/options/stage/state/progress/checkpoint/error), clips (timings/transcript/style/post metadata/render revision), events (activity/notifications), usage (provider/model/purpose/input/output/creator/job), posts (account/clip/time/state/attempt/idempotency/provider receipt), downloads (pinned manifest/bytes/status), live_segments (job/sequence/start/end/path/state), oauth_states (hashed one-use state/expiry/PKCE), public_media (hashed token/clip/expiry). File paths are internal IDs resolved under the workspace; native file dialogs grant explicit imports. Secrets only in OS Keychain, never SQLite/logs/public RPC output.

## RPC and media

One typed Electrobun RPC contract with runtime schema validation for every mutation. Main-to-view change events trigger refresh. Untrusted transcripts/titles/chat never execute markup or commands; AI output is schema checked and bounded. Native subprocess arguments are arrays, never shell strings. Local capability URLs serve only known media IDs with Range support. A separate tunnel-facing server permits only OAuth callbacks and expiring media; no app RPC endpoint is exposed. Browser OAuth uses state, PKCE when supported, one-use expiry and backend token exchange.

## Job lifecycle

queued -> running(stage/checkpoint) -> succeeded | failed | cancelled. Cancellation persists first, aborts network and process groups, and is checked between bounded chunks. Restart turns orphaned running jobs into queued recovery work; completed outputs are reused only when valid and matching the render revision. Atomic temporary output rename prevents partial clips appearing as complete. Live segments are finalized before indexing and retained while clipping holds references. Posting has separate states queued/uploading/processing/posted/failed/blocked/cancelled; ambiguous uploads require reconciliation rather than blind duplicate submission.

## AI decision

Decision: typed fetch behind internal AIClient, not Vercel AI SDK.

1. Same behavior: the SDK has direct Gemini, Anthropic and compatible providers, custom base URLs, structured output and token usage. Its current Google provider even supports Interactions. Exact reference behavior still needs custom model discovery/filter/ranking and usability probes, Gemma schema refusal fallback, parameter stripping, unexpected SSE/tool-call answers, purpose-specific fallback/retry budgets, unreadable-answer token accounting, and word annotation mapping. Small custom wrappers are possible, so this criterion is plausible, not claimed impossible.
2. Still free: direct SDK providers can use user keys/local endpoints without Gateway or hosted accounts. Pass. The SDK itself does not make the providers free; user provider billing still applies. Development never uses paid calls.
3. Easier development: not established. reference ai.py uses only three HTTP wire formats for 17 provider entries. Most parity-sensitive code sits outside ordinary generation. Maintaining SDK adapters plus the same discovery/recovery policy and low-level compatibility fallback is not clearly less code than porting those three wire formats. This fails the user's required clear advantage, so use fetch.

AIClient currently implements models, test, generate(schema), inline image/audio inputs and usage callbacks. Inline hearing is implemented; optional Interactions word timing uses CUTSY_AI_TIMING_MODEL and is fixture-verified. Dedicated see/hear convenience interfaces and raw-text image inspection remain planned. Three protocol adapters, shared timeout/retry/redaction, maximum 3 attempts, ordered model fallback, daily-limit skip, Retry-After clamping and short live budgets. All parsed output passes runtime schemas even when provider claims structured output. Fixtures cover all wire formats without keys.

Evidence: frozen studio/ai.py (722 lines), brain.py ask_ai/retry_wait, usage.py (97 lines); https://ai-sdk.dev/providers/ai-sdk-providers/google and https://ai-sdk.dev/providers/openai-compatible-providers. Preflight details in research.md.

## Native supply chain and licensing

Pinned manifests include URLs, versions, SHA-256, archive limits, executable allowlist, license and matching source. Downloads resume only when validators match; hash before safe extraction, reject traversal/symlinks and atomic install. ffmpeg requires libass/libx264 and hardware encoder, rejects nonfree. Hardware encode trial falls back to libx264 on failure. Ship corresponding build source/config/patches and dependency notices with or alongside matching binary artifacts. Model licenses remain distinct; Sora OFL and upstream notices shipped unchanged. App bundles LICENSE, NOTICE and THIRD_PARTY_NOTICES.md with source link in About.

## Milestones and verification

1. Durable store/jobs/tools/AI contracts plus local file -> speech -> picks -> captioned render. Test cancellation/restart/schema failures and package launch.
2. Video-first workspace, import, library/editor/styles/creators and first-run flow. Typecheck, interaction/agent tests, package playback.
3. Language/layout/ad/static/facecam/podcast parity and native asset installation. Deterministic audiovisual fixtures.
4. Live capture/buffer/chat/clipping/recovery and discovery/campaigns. Synthetic HLS/chat/restart tests.
5. OAuth/post queue/scheduler/caps/receipts/views and provider restrictions. HTTP fixtures only; never real posting.
6. Storage/alerts/updates/licensing and complete packaged regression. Report all user-only credentials/signing/platform checks as unverified.
