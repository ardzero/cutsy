# B3 progress

B3a now has a real worker lane, AppService action commands and a passing stable packaged HLS check. B3b remains outside this change. The function inventory below records the earlier foundation stage; the latest integration evidence is at the end.

## Completed prerequisites

- B4 accepted commit merged into pc: ab151f5. Original tests unchanged.
- Active job lanes and clip leases protect maintenance, migration and updates.
- Worker usage context is isolated for every job.
- Pipeline hearing, preparation and render stages extracted: 8744993.
- Live segment placement has a Python-generated differential fixture.
- Buffer retention, clip coverage, URL normalization, retry and chat policy tests pass.
- LiveWatchData is a boundary for B5. No profiles implementation imported.

## Function status

- live._trim_names: ChatSignals.add, tested only.
- live.media_safe: not ported.
- live.normalize: normalizeLiveUrl, tested only.
- live._start_failed: StartBackoff.fail, fake-clock tested only.
- live._start_wait: StartBackoff.remaining, fake-clock tested only.
- live._Quiet.debug: not ported.
- live._Quiet.info: not ported.
- live._Quiet.warning: not ported.
- live._Quiet.error: not ported.
- live.resolve: resolveLive and liveMetadata, Python differential fixtures; injected bounded yt-dlp runner.
- live.active: not ported.
- live.active_mine: not ported.
- live.active_for: not ported.
- live.follow_campaign: not ported.
- live.mine: not ported.
- live.piece_seconds: not ported.
- live.Session.__init__: not ported.
- live.Session._ask_ai: not ported.
- live.Session._find_facecam: not ported.
- live.Session._game: not ported.
- live.Session.start: not ported.
- live.Session.start_chat: not ported.
- live.Session.stop: not ported.
- live.Session._piece_len: SegmentClock.place, fixture tested only; native duration callback not connected.
- live.Session._trouble: not ported.
- live.Session._read_audio: LiveAudio.follow, whole-sample reads and durable offsets; session consumer not connected.
- live.Session._follow: not ported.
- live.Session._trim_audio: LiveAudio.trim, saved-sample gated deletion, restart tested; session not connected.
- live.Session._ingest: not ported.
- live.Session._ingest_loop: not ported.
- live.Session._scan_segments: not ported.
- live.Session._place: SegmentClock.place, fixture tested only; recorder not connected.
- live.Session._keep_from: keepFrom, tested only; buffer not connected.
- live.Session._chat: followChat injected IRC transport, split-frame/PING/reconnect tests; session not connected.
- live.Session._kick_chat: followChat injected recent-page transport, reconnect/backlog tests; session not connected.
- live.Session._chat_spike: ChatSignals.spike; network orchestration missing.
- live.Session.chat_people: ChatSignals.people; network orchestration missing.
- live.Session._transcribe_step: not ported.
- live.Session._watch_spikes: not ported.
- live.Session._ai_check: not ported.
- live.Session._verdict: not ported.
- live.Session._triggers: not ported.
- live.Session._manual_step: not ported.
- live.Session._add_clip: not ported.
- live.Session._render: not ported.
- live.Session._cut: not ported.
- live.Session._cut_once: retainLiveClip atomic concat with buffer leases; native synthetic boundary copy verified, alignment/waiting not connected.
- live.Session._align: not ported.
- live.Session.clip_last: manualSpan tested; submission/session integration remains.
- live.Session._save_state: not ported.
- live.Session._publish: not ported.
- live.Session._analyze: not ported.
- live.Session._cleanup: not ported.
- live._clip_span: clipSpan, tested only.
- live._pieces_on_disk: not ported.
- live.recover: not ported.
- live._plain: not ported.
- live.attach: not ported.
- live.resume: not ported.
- live._rebuild: not ported.
- live._carry_on: not ported.
- live.start_session: not ported.
- live._full: not ported.
- live._watch_user: not ported.
- live.check_now: not ported.
- live._watch_one: LiveWatcher.check over B5 interface, skip/offline/backoff tests; scheduler not connected.
- live.watch_loop: not ported.
- live._resume_recordings: not ported.
- live._stopped_for_good: not ported.
- live.start: not ported.
- capture.remote: not ported.
- capture.folder: not ported.
- capture._write: not ported.
- capture._read: not ported.
- capture.Local.__init__: not ported.
- capture.Local.alive: not ported.
- capture.Local.stop: not ported.
- capture.Local._reap: not ported.
- capture.Remote.__init__: not ported.
- capture.Remote.state: not ported.
- capture.Remote._asked_for: not ported.
- capture.Remote.alive: not ported.
- capture.Remote.stop: not ported.
- capture.recorder_up: not ported.
- capture.start: not ported.
- capture.running: not ported.
- capture.forget: not ported.
- recorder._allowed: not ported.
- recorder._gone: not ported.
- recorder._round: not ported.
- recorder.main: not ported.
- brain.find_live_clips: not ported.
- brain.judge_transcript: not ported.
- brain.judge_signals: not ported.
- jobs.submit_live: not ported.
- jobs._live_worker: not ported.
- jobs._cam_box: not ported.

## Verification

- Typecheck and 232 backend tests pass. Existing expectations untouched.
- 12 UI tests pass. Build and stable macOS arm64 package pass.
- Build/package ran before the final policy-only tests; policies are not yet reachable.
- No packaged HLS recording, segment-boundary clip, recorder kill/recovery or frame inspection has run.
- No live services, real streams, UI changes, posting or push.

## Capture foundation continuation

- Added OwnedCapture with PID, kernel start time and per-run UUID metadata marker checks before each signal.
- Native macOS ps inspection verified against a synthetic local ffmpeg process. Environment inspection was insufficient, so identity uses output metadata in argv.
- Added atomic recording intent/identity files and a durable rolling-buffer checkpoint.
- Only completed CSV lines finalize segments. Restart scanning is idempotent; clip leases pin boundary-spanning pieces against retention.
- Added LiveRecorder stop/recover/tick orchestration and low-disk stopping. Incomplete spawn ownership preserves files and refuses automatic cleanup.
- Five focused capture tests cover PID reuse, escalation, restart, partial pieces, leases, malformed lists and low-disk stop.
- Typecheck, 237 backend tests and 12 UI tests pass. Logs: /tmp/cutsy-b3-capture-{tests,ui}.log.
- Step 1 remains incomplete: yt-dlp ownership/resolution, automatic orphan reconciliation for the spawn/persist window, audio retention and packaged capture verification remain.
- Steps 2 through 6 remain outstanding. No worker/RPC connection or packaged HLS run has been added.

## Capture recovery continuation

- Native process enumeration reconciles exactly one UUID-marked orphan in the spawn/persist window. Ambiguous ownership fails closed.
- Incremental PCM follower retains odd bytes until paired, resumes durable offsets and deletes only saved closed audio.
- Resolver uses owned, cancellable, bounded yt-dlp runner and reference-generated metadata fixtures.
- Focused tests: 9 pass. Session, worker, RPC, chat, signals, watch and packaged HLS remain outstanding.

## Session continuation

- LiveSession foundation persists part/status/retry state and orchestrates injected resolution, relay lifetime, recorder recovery, PCM following and stop/finish.
- Stop during an in-flight resolution cannot spawn a recorder; finish persists across reconstruction (focused race test).
- Audio part transitions preserve sample positions. Native session execution, durable transcript consumer, worker and typed RPC are still not connected.
- Full validation: 242 backend tests, 12 UI tests and typecheck pass. Logs /tmp/cutsy-b3-continuation-{tests,ui}.log.

## Chat continuation

- Twitch IRC and Kick/YouTube recent-page orchestration over injected transports. Reconnect, cancellation, bounded frames, deduplication and backlog suppression tested without networks.
- YouTube is an explicit extension: reference supplies no YouTube chat signal. No native provider transport or session integration is claimed.

## Watch continuation

- LiveWatcher checks preferred channel first, suppresses duplicate checks, respects active/resuming/capacity, clears manual-stop skip only after every channel is offline, and backs off failed starts.
- Injected watch test covers offline reset and retry suppression. No scheduler or B5 runtime wiring yet.
- Latest full checks: 246 backend tests, 12 UI tests and typecheck pass.
- None of the six requested acceptance steps is fully complete. Native provider chat, worker/RPC, analysis/judges/clips, campaign following and packaged HLS acceptance remain outstanding.

## Manual source continuation

- Boundary-spanning retained source copy pins all selected finalized segments until atomic output publication; cancellation/error releases pins and removes temporary files.
- Local native ffmpeg synthetic 18-second video produced a 0..12.064-second retained source for requested 4..10 seconds. Frames inspected at seconds 4 and 8.
- Evidence: /tmp/cutsy-b3-native-clip/{retained.ts,before.png,after.png}. This is not the packaged growing-HLS acceptance run.


## B3a worker integration and packaged acceptance (2026-12-02)

- Worker owns LiveSession, owned native recorder, resolver/relay lifetime, segment scanning/placement, buffer retention, audio read checkpoints, retry and Store publication.
- AppService action schema supports startLive, stopLive, resumeLive, clipLast and liveState. Commands cross the process boundary through the migrated live_commands table. Existing clipLive remains compatible.
- Manual clips retain finalized segments under buffer leases, save a normal Clip and submit a normal render job through Pipeline.prepare/render. Manual bounds use the recorded video clock, with source offsets preserved.
- Worker startup requeues interrupted live lanes. Session reconstruction reconciles recorder identity markers, buffer checkpoints and audio positions; explicit resume can reopen a finished session.
- Stable acceptance passed: /private/tmp/cutsy-ui-review/run-pwiWh5/report.json. Three finalized pieces before clipping; 12-second clip crossed three pieces; recorder PID 66534 was killed and replaced by 67619, with new finalized footage; recording and render succeeded; deletion succeeded; no owned process survived cleanup.
- Inspected frames: /private/tmp/cutsy-ui-review/run-pwiWh5/before.png and after.png. Valid moving synthetic video on both sides of the segment boundary.
- Typecheck and all 247 backend tests pass. Existing expectations unchanged.
- Harness now defaults to dev, accepts --dev explicitly and requires --stable for the stable bundle. Dev mode builds with hutch electrobun build --env=dev and launches Cutsy-dev.app without --watch. Prepare with hutch electrobun prepare and bun scripts/build.ts. Run bun scripts/packaged-check.ts --dev --live; reserve --stable --live for final acceptance.
- No chat, judges, automatic watch scheduler, live external stream, posting, push or UI changes were added.
- Dev harness check passed with exit code 0 after the mode switch: /private/tmp/cutsy-ui-review/run-OumChY/report.json; no owned process survivors. Fixture setup now waits for the initial playlist before launching the app.

## B3b worker integration (2026-12-02)

- Native anonymous Twitch TLS IRC, Kick recent-page polling and YouTube continuation polling feed ChatSignals in the recording lane. Cancellation, bounded responses, reconnect and backlog policy remain active. Only IDs/authors are retained.
- LiveAnalysis durably checkpoints pending PCM before the audio follower acknowledges it, transcribes quiet-boundary chunks locally, offsets words to the recording clock and publishes the normal parent transcript for rendering.
- Scheduled, loudness/chat spike and spoken-clip checks invoke separate words-only and signals-only prompts. Score, hourly quota, minimum gap, forced minimum and either/both policies gate automatic retained-source commands. Creator phrases queue direct clips. Final stop drains transcript and waiting clip commands.
- Automatic picks reuse buffer leases, retained source copying, normal Clip persistence and the real worker render lane. Current creator/campaign settings are applied through Jobs.options at submission.
- WatchRuntime runs in the actual worker, consumes CreatorSignals check-now requests, uses Profiles and LiveWatcher backoff/skip policy, creates normal live jobs and queues stop commands when profiles report offline. Manual stops keep skip_stream until every channel is offline.
- Real-service evidence: tarik live (4,478 viewers at check); anonymous Twitch chat connected for 20 seconds and counted 8 messages. No chat sent; no message text/transcript/content committed or sent to AI. Kick and YouTube native endpoints remain fixture-tested only.
- Dev baseline HLS regression passed: /private/tmp/cutsy-ui-review/run-9rsGKb/report.json. Automatic dev acceptance: /private/tmp/cutsy-ui-review/run-0kQlTz/report.json. Watch started recording, independent mocked judges selected a score-95 clip, normal rendering succeeded, fixture offline transition stopped recording, and cleanup reported no survivors.
- Automatic acceptance uses fixture transcript and activity counts, with mocked AI, over actual growing HLS/recorder/worker/render/service processes. It does not prove real-stream ASR accuracy or live-provider AI selection.
- Verification: 322 backend tests, 12 UI tests, typecheck and touched-file Prettier pass. Build passes; existing missing-icon warning remains. Logs: /tmp/cutsy-b3b-{tests,ui,build}.log and auto-final.log.
- Remaining fidelity limits: legacy brain.find_live_clips combined-evidence helper is superseded by independent judges, not separately ported; one automatic candidate is submitted per check; verdict history UI data is not yet published; loudness buckets at quiet chunk boundaries are approximate; no bounded historical-recovery window or maximum-recording-hours policy has been added. Native Kick/YouTube chat and real local-ASR automatic clips remain unverified.

- Final automatic dev rerun passed: /private/tmp/cutsy-ui-review/run-0kQlTz/report.json. Inspected before.png and after.png: moving fixture video and rendered captions at both positions; no owned process survivors.

### Active recording campaign follow-up

- activeFor locates the creator's queued/running live job. Every nondeleted CreatorSignals settings change now calls followCampaign before acknowledgement, persisting campaignKey, Jobs.options and the full settingsFor result in that job. Analysis reads the persisted settings. The optional regroup hook is called when supplied; no grouping implementation exists in this worker.
- Clip creation snapshots options, hashtags and campaign extras. Logos are copied into the owning job before asynchronous retention, preserving old queued clips and rerenders when the creator switches campaign or the original logo is removed. Pipeline preparation and rendering read each clip's snapshot.
- Mid-recording campaign-switch test covers signal consumption, persisted settings, later-only tags/logo, immutable prior clip rendering, pinned logo survival and the optional regroup hook.
- Fixture channel mapping is accepted only with verification directory/data-root/report markers and a matching stored fixture channel. The target must be loopback HTTP /live.m3u8. Normal channel URLs continue through validateSourceUrl and normal provider validation. Guard test covers absent markers and unrelated channels.
- Latest dev automatic acceptance after campaign wiring: /private/tmp/cutsy-ui-review/run-epjv7L/report.json, automatic clip rendered, watch start/stop passed, no survivors. Earlier final frames inspected: /private/tmp/cutsy-ui-review/run-0kQlTz/before.png and after.png.
- Final checks: 322 backend tests, 12 UI tests, typecheck and touched-file Prettier pass.

## B3c continuation

- Multiple candidates now follow the one/two cap at ai_every_min <=2/>2, with overlap filtering in judgeTranscript and min-gap checks against accepted and pending commands.
- Complete one-second loudness windows are accumulated on PCM ingestion, preserving partial seconds across reads and reconstruction; speech chunk boundaries no longer overwrite levels.
- Six verdicts are stored durably and liveState returns newest first. Trigger labels, skip-on-gap and AI-error verdict coverage remain incomplete.
- Session checkpoints retain start/save wall clocks. Historical sessions older than 30 minutes stop before resolving new footage and drain clips in runLive. Explicit resume overrides the historical cutoff.
- live.maxHours positive values bound recording wall time; zero defaults to unlimited, matching local reference configuration. Waiting commands pin their footage and default buffer retention is 20 minutes.
- Recovery does not yet implement the reference's six delayed resolver attempts or automatically create a fresh creator recording after an expired session. This remains a fidelity gap.
- Piece placement already enforces 1..24 seconds with native probe fallback and six-second fallback; queued footage uses the existing 38-second margin and leases.
- The function inventory above is historical foundation status, not evidence that all standalone functions are independently ported. Remote capture/recorder daemon functions are intentionally omitted in a single-user owned-worker architecture. Alignment of retained audio against transcript and manual AI description remain missing.
