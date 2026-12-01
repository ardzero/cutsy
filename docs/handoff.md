# Backend B2
- Seven requested follow-up items implemented. pc only; main/pc-b4 and UI untouched.
- B1 evidence remains in b1-verification.md. B2 details: b2-verification.md.
- Item commits: e5bd9b6 progressive/audio-first; 81e80a5 worker lanes;
  1f73184 cancel/delete; 00dc61a remake caches; d2b81da retention/FFT/housekeeping;
  0fa94c0 preview/artwork; bbfd9e9 public projection/epoch.
- Follow-ups: 551de81 checkpoint/cancellation regression; c6424e2 camera persistence.
- Typed jobs RPC: text/postText/draft autosave, render/trim, duplicate, spoken,
  sources, queue/ETA/epoch, restyle and opt-in worker housekeeping.
- URL processing: audio-first, short whole-download retry/fallback, initial sections,
  0/20/60 retry waits, ten-minute progressive blocks and durable restart checkpoints.
- Quick lane runs beside load-admitted heavy lanes. Clip leases cover all writes;
  fifteen-minute deadlines abort stalled native work. Renders have bounded concurrency.
- Cancellation drops unfinished clips; retry revives them. Finished outputs survive.
- Deletion rejects links, escaped directories, posted assets and in-use references.
- Remakes reuse correction/translation caches; visibility, detected speech language,
  requested cuts and initial emoji quotas follow the reference behavior.
- Source cameras cache success/absence and persist creator cameras. Creator/campaign
  result options inherit before explicit overrides. Sources helper includes pieces/buffers.
- CUTSY_TIDY=1 enables lossless retained sections with bounded-window FFT correlation,
  three-day downscaling, and housekeeping at startup+2min then every six hours.
- Preview uses cached oEmbed, metadata fallback and bounded public HTTPS artwork.
- Public job/clip projection removes local paths and private caches from snapshots.
- Verification: typecheck, 180 backend tests, 12 UI tests, build and stable package pass.
- Tests are now committed: tests/jobs.test.ts and tests/packaged/jobs.ts.
- Native lifecycle imports a local fixture, cancels/resumes rendering, edits during
  another video render, deletes owned directories and preserves the external source.
- Packaged fixture seeds transcript/pick checkpoints: native ASR accuracy and external
  AI/downloader services remain unverified. No real accounts, paid calls or posting.
- No existing expectations edited; only new-path mocks added to the URL pipeline test.
- Corrected failures: caption overwrite, duplicate English fetch/write, generator
  input mutation, request narrowing, and progressive shared-policy/checkpoint races.
- Not retained as standalone reference functions, using accepted substitutions:
- jobs._FairQueue._room: LoadMonitor/canAdmit replaces condition-variable admission.
- jobs._FairQueue.put: SQLite queue replaces user lines in single-user mode.
- jobs._FairQueue.get: typed durable claims replace condition-variable retrieval.
- jobs._FairQueue.done: active worker tasks replace semaphore bookkeeping.
- jobs._FairQueue.ahead: single-user FIFO positions replace multi-user rotation.
- jobs.save: SQLite WAL replaces JSON writes.
- jobs._put_in_place: SQLite transactions replace JSON rename retries.
- jobs._load_file: Store.recover replaces legacy JSON loading/migration.
- jobs._remap: legacy JSON path migration is not applicable to the SQLite store.
- jobs.load_user: one local store replaces user-directory scanning.
- jobs.load_all: one local store replaces multi-user loading.
- transcribe._pool: native process isolation replaces resident recognizer pools.
- transcribe.unload: process exit unloads the model.
- transcribe._model_files: pinned artifact layouts replace recursive model discovery.
- transcribe._sherpa: pinned native executable replaces Python library loading.
- transcribe._load_sherpa: pinned native executable replaces Python/GPU probing.
- transcribe._new: native CLI creates its recognizer per process.
- transcribe._take: isolated native processes replace blocking pool leases.
- transcribe._take_now: isolated native processes replace nonblocking pool leases.
- transcribe._give_back: process exit replaces pool return.
- transcribe._recognizer: native subprocess lifetime replaces Python context manager.
- transcribe.decode_pieces: bounded native chunk processes replace batched streams.
- transcribe._remote_ok: remote ASR is explicitly out of scope.
- transcribe._decode_remote: remote ASR is explicitly out of scope.
- Other helpers are combined into Jobs, Pipeline, TranscriptSource, Media and worker.
- Next: B3 live backend and B5 creator/discovery workflows; B4 remains separately owned.
