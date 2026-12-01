# Group 1 partial handoff

- Work stays on `pc`; main untouched. User's AGENTS.md edit remains uncommitted.
- 066805d fixes isolated packaged checks, cancelled-job Retry and worker pause handling.
- d32b5c0 adds basic persisted Styles CRUD and migrates editor layout/lifecycle.
- Correction to group 0: its launchers were NOT stopped. PIDs 17421 (21:49:24)
  and 29984 (21:56:15) were still running with the shared fixture markers.
- Rechecked both start times and CUTSY_DATA / CUTSY_VERIFY_UI_DIRECTORY before
  SIGTERM. Both exited; later environment scan found no matching old processes.
- Group 0 did produce report.json and composer.png at 21:50. Its timeout was
  not evidence of a broken app. Shared command directories made evidence ambiguous.
- Reusable check: `bun scripts/packaged-check.ts scripts/packaged-attachments.js`.
- Each invocation gets its own data/commands/report server, records app-written
  PID and process identity, stops only matching marked processes and checks exit.
- Fixture native picker is gated by temporary run markers and an exact fixture path.
- Attachment test uses synthetic non-playable file; link metadata is not live verified.
- Worker now respects paused setting before claiming work. Packaged lifecycle test
  pauses processing and checks queued cancel -> acknowledged cancelled -> retry.
- Retry was invisible for cancelled jobs without error; now shown, disabled at Stopping.
- Home greeting follows reference: morning before 12, afternoon before 18, evening later.
- App's four useEffect calls and editor's two migrated to ref cleanup/derived state.
- Remaining useEffect calls: 3 (shortcuts 1, ClipCard/Thumbnail 2), down from 9.
- CSS: 4,184 lines across src/mainview/*.css, down from 4,240 (56 editor lines removed).
- App/shared legacy CSS migration remains incomplete; index.css preserved.
- Styles: create/edit/delete existing schema, persistence and composer template selection.
- Styles/editor are NOT 1:1 reference yet. No live style previews, sample source/default,
  drag placement, full caption/heading controls, renderer template parity or timing UI.
- Facecam detection, shot-aware split, quality filtering and ad skip remain missing.
- Renderer still has basic ASS, static half-frame podcast and cropped gameplay.
- Next: finish clip editor, Styles and renderer parity, then facecam, split, quality, ad skip.
- Posting remains deferred. No accounts, keys, push, publish or paid API calls used.
- Verification: 83 backend tests, 12 UI tests and typecheck passed; stable package built.
- Packaged fixture check passed attachments, cancel/retry, evening greeting, style creation.
- Evidence directory and final process list are recorded below after the final check.
- Final evidence: /private/tmp/cutsy-ui-review/run-KirmDW/report.json and screen.png.
- Final run stopped marked native PIDs listed in report.json; survivors is empty.
- Screenshot shows basic Styles list, not a faithful reference preview gallery.
- Previous successful evidence: /private/tmp/cutsy-ui-review/run-knXtwL/.
- Build warnings: optional icon source absent and existing large JS chunk.
- Follow-up fixes: wrap narrow Styles actions; verifier creates its parent directory.
