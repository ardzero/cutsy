# Backend jobs, media and speech checkpoint

B2 is incomplete. The commits provide working additions, not full jobs parity.
B4 and pc-b4 were not edited. UI files were not edited.

Typed `jobs` RPC validates requests at runtime. Requests: text, postText,
render, duplicate, spoken, sources, queue, restyle, housekeep. Responses expose
clips, transcript text, source job IDs, counts or a cleanup job ID. Source paths
are resolved by the backend. Existing import/cancel/retry/delete/manual actions
remain on the existing action RPC.

Implemented additions:

- Metadata/draft autosave preserves revision, file and render state. Text tags
  match reference normalization; postText applies the separate eight-tag policy.
  Sidecars are written atomically when a rendered file is present.
- Duplication runs in a transaction, preserves the original and clears output
  ownership. Invalid trims roll back. Requested renders enforce 3 to 180 seconds,
  source bounds and retained-section bounds and clear editor drafts.
- Queue claims prioritize render jobs. Queued style refresh follows template
  edits, deletion and default changes. Render refresh preserves translated words.
- YouTube routes try direct, alternative clients and optional CUTSY_YT_PROXIES,
  remember a successful route, cool refused routes and retry data refusal once.
  Network integrations are mocked only. No live service claim.
- Media supports audio-only and bounded section downloads. Section recovery uses
  exact encoding so source offsets do not require full-audio correlation.
- Source cleanup requires CUTSY_TIDY=1 and a typed housekeep request. Worker
  executes it serially. Only finished jobs with finished/dropped clips qualify.
  All retained sections are encoded and probed before any source is removed.
  Imported files outside the job directory are never deleted. Failed clips keep
  their source. This is intentionally stricter than the reference.
- Remakes recover retained sections or refetch URL sections, translating only the
  render clock. Clip metadata and transcript timings remain on the original clock.
- Speech falls back to English for unknown languages, skips short/silent chunks,
  collapses duplicate words and applies reference final duration rules. Streaming
  silence uses 50 ms RMS frames, an approximation at partial-frame boundaries.
  Final words are persisted for later editing.

Verification:

- `bun run typecheck`: passes.
- `bun run test`: 157 pass, 0 fail, 1588 assertions.
- `bun run test:ui`: 12 pass. Existing jsdom media pause warnings remain.
- `bun test /private/tmp/cutsy-b2.test.ts`: 6 pass, 42 assertions. Includes a real
  ffmpeg retain/delete/resolve fixture, external-import protection, transaction
  rollback, autosave, reference tags/speech and mocked route cooldowns.
- External generator: /private/tmp/cutsy-b2-fixtures.py. Committed JSON fixtures
  are job-tags.json and speech-final.json under tests/fixtures.
- `bun scripts/build.ts`: passes. Stable package build passes, with existing
  missing icon and absent release URL warnings. No UI or packaged behavior check
  was run for this checkpoint, so there are no new screenshots.

Failures corrected without changing existing test expectations:

- Refreshing a stored clip overwrote translated caption words. Refresh now only
  copies style and user text. The original caption test passes unchanged.
- The new speech fixture generator mutated its input while calling the reference.
  Generator now deep-copies input before generating expected output. Expected
  values were regenerated from reference, never hand-edited.
- Adding grouped text request variants required explicit TypeScript narrowing
  before render requests. Typecheck passes after the guard.

Remaining functions and infrastructure substitutions are in handoff.md.
