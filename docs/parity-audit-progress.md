# Non-live parity audit progress

This is an incomplete audit, not a claim of full parity.

- Confirmed branch pc-b4 and requested worktree; hostname Farhans-MacBook-Pro.local.
- d4ffd5f: manual descriptions and text refresh now have typed clipDescription RPC.
  Frozen Python fixtures compare fallback, retry, exact prompts, game tags and cleanup.
  RPC returns a metadata-only Pick with zero start/end; no rendered clip is created.
- 35cfd9d: passage proofreading accepts Unicode decimal digits, matching Python.
  Existing pipeline/prepare.ts calls fixHeard; no pipeline edits were needed.
- ed693cc: long repetitive passage alignment now uses Python's popular-token seed
  policy. Shared word similarity also measures Unicode code points.
  Existing brain/listen.ts calls placeWords; no live edits were made.
- Existing test expectations were not edited. New description test normalizes
  Python's fallback object with RPC-required zero start/end fields.
- Shared edits: service.ts (four added lines), index.ts (one handler), shared/rpc.ts.
  No jobs, store, pipeline, worker, UI, live, other checkout or branch changes.
- docs/parity.md feature rows use the requested vocabulary; live rows defer to B3,
  posting rows defer to the user. Function reconciliation is only partial.
- Outstanding: exhaustive comparison of ai/media/render/transcribe/fetch_model/tools,
  jobs/creators/templates/storage/config/load/roman/games/hashtags; complete function
  status replacement, reachability review and portfolio cleanup. Existing implementations
  for those modules must be read against the frozen source before certifying them.
- Verification logs: /tmp/cutsy-parity-{tests,ui,typecheck,build,package}.log.
- Current checks: 280 backend tests, 12 UI tests, typecheck, build and package pass.
- Packaged import-to-clip passed: one captioned clip, 23 words, 0.33 to 7.79 seconds,
  three mocked AI calls. /private/tmp/cutsy-parity-core-FvlxKg/core-report.json.
  Owned packaged processes shut down; no real accounts or Keychain writes.
