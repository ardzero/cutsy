# Backend jobs, media and speech verification

The seven requested B2 follow-up items are implemented. UI and pc-b4 were not
edited. Posting stays deferred. Live recording remains B3 work.

## Changes and function mapping

1. `Pipeline.run` downloads audio first. Short whole-video downloads run alongside
   transcription and picking, retry once and fall back to sections. Videos over
   twenty minutes are processed in ten-minute blocks. Each block's picks and
   completion checkpoint commit together. Clip preparation/render overlaps later
   blocks. Restart skips committed blocks and valid finished renders. Audio,
   metadata and borrowed transcript caches are durable. `JobSources.fetch` retries
   sections at 0/20/60 seconds with abortable waits and fresh refusal routes.
2. The worker runs a quick render lane beside adaptive heavy lanes. `LoadMonitor`
   samples CPU, available memory (free plus inactive on macOS) and disk. Admission
   always allows the first heavy job; additional starts are six seconds apart
   while below pressure thresholds. Render concurrency is bounded. SQLite clip
   leases cover source fetching, caption preparation and encoding. Fifteen-minute
   clip deadlines abort native work. Typed queue results include ETA and epoch.
3. Cancel drops unfinished clips and preserves completed clips. Late completion
   cannot resurrect a dropped clip. Retry explicitly revives unfinished clips.
   `deleteJobFiles` verifies workspace containment, rejects symlinks, posted
   assets, active leases and cross-job references, then removes only its own
   directory. External imported files are preserved.
4. Initial renders and remakes share preparation. Corrected and translated words
   cache by exact cut and language; heard words are reused within their span.
   Visibility gates caption work and word retiming. Detected installed speech
   language wins over configured fallback. Requested cuts survive no-speech
   answers. Initial heading emoji follow the reference score quota. Source camera
   lookup coalesces concurrent clips, caches absence and persists creator cameras.
   Creator/campaign result options inherit before explicit overrides. Metadata
   sidecars are written atomically after rendering and text autosave.
5. `JobSources.slim` copies source sections losslessly, locates their clocks with
   FFT audio correlation, probes every section, then removes owned whole sources.
   Correlation decodes bounded windows rather than entire long videos. Sources
   remain when a clip failed. Three-day 1080p shrinking preserves duration.
   Housekeeping queues two minutes after startup, then every six hours, only
   with CUTSY_TIDY=1. It also removes unreferenced stopped-recording buffer files.
6. `Media.preview` implements cached oEmbed-first lookup, shallow rejection and
   metadata fallback. Artwork requires HTTPS, public DNS answers pinned to the
   connection, no redirects, supported MIME/magic bytes and a 600 KB cap. Local
   thumbnails use the reference timestamp/size. Completed downloads choose the
   largest non-partial result. Providers remain mocked during verification.
7. Snapshot jobs expose whitelisted checkpoint fields. Local source paths, heard
   words and caption/translation caches are excluded; clip files become opaque
   IDs. Public projection also applies to job/clip action responses. Queue epoch
   persists in SQLite and changes with queue state/admission pressure.

## Verification

- Typecheck passes; backend suite: 180 pass, 0 fail, 1712 assertions.
- UI suite: 12 pass. Existing jsdom media pause warnings remain.
- `tests/jobs.test.ts`: 23 tests, including reference tags, final speech words,
  FFT offsets, real ffmpeg retention, progressive restart, two-connection clip
  ownership, timeouts, retry timing, cancellation, deletion, preview and projection.
- Committed reference fixtures: job-tags.json, speech-final.json, audio-offset.json.
  Generators remain external under /private/tmp/cutsy-b2-{fixtures,offset-fixtures}.py.
- `bun scripts/build.ts` and stable package build pass. Existing icon/release URL
  warnings remain. No real provider calls, accounts, posting or user media used.
- Reproduce native lifecycle with `bun tests/packaged/jobs.ts`. It imports an
  actual local audiovisual fixture through the packaged backend, cancels during
  rendering, resumes, edits a completed clip while another job renders, and
  deletes both owned directories while retaining the external fixture.
- This lifecycle test seeds transcript/pick checkpoints to keep it offline. It
  verifies real packaged worker/render/cancel/retry/delete behavior, not live ASR
  accuracy or external AI/download availability. Unit fixtures cover those paths.

## Resolved failures and expectation changes

No existing expected result was edited. The URL pipeline test gained mocks for
new audio-download and thumbnail calls. New regression tests were added.

The initial translated-word overwrite was fixed by refreshing only user metadata.
Concurrent English fallback calls now share one fetch and one cache write.
Progressive tasks copy their policy options and merge current durable checkpoints,
so a later block cannot alter an earlier cut or lose its completion marker.
Deadlines interrupt waiting for whole-video fetches; unused background fetches are
aborted and joined. The external speech generator now deep-copies reference input
before deriving expected output. TypeScript narrowing errors were corrected.

Accepted infrastructure substitutions: SQLite WAL instead of per-user JSON files,
single-user FIFO instead of user fairness, and native speech processes instead of
Python recognizer pools or remote ASR. Details are in handoff.md.

Final packaged evidence on the completed code:

- Report: /private/tmp/cutsy-ui-review/run-oizLjw/report.json
- Screenshot: /private/tmp/cutsy-ui-review/run-oizLjw/screen.png
- Both unfinished clips became dropped, then both resumed to succeeded.
- Edit was submitted while the second job was running; remake reached revision 2.
- Both owned directories were removed, external fixture retained, zero survivors.
- Build logs: /private/tmp/cutsy-b2-{build,package}.log.
- Suite logs: /private/tmp/cutsy-b2-progress-tests.log and cutsy-b2-ui.log.
