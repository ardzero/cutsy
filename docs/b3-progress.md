# B3 live backend: remaining limits

- Native Kick and YouTube chat are parser/reconnect fixture tested; real-provider checks remain unverified.
- Automatic dev checks use actual local growing HLS, capture and rendering with mocked speech and judges. Real-stream local-ASR automatic selection accuracy remains unverified.
- Retained clips now use local audio-to-transcript voting alignment and one second-cut drift correction attempt. Accuracy on actual drifting streams is not yet verified.
- Manual clips retain/render and run the existing AI description step, with mocked AI coverage and safe manual fallback.
- Capture uses owned local subprocesses. Remote recorder daemon, multi-user capacity and remote ASR are outside the single-user local scope.
- Legacy combined-evidence find_live_clips has no caller here; independent words/signals judges implement the active live selection path.
- The exhaustive function audit and extra differential fixtures were explicitly skipped by the user.

Recovery now uses six delayed rounds, drains waiting clips before fresh fallback and suppresses duplicate creator recordings. Seven consecutive short recorder deaths exhaust six delayed restarts. A minute of received audio resets that short-failure sequence. Restart state, original timer, PCM position, transcript, buffer and verdict history remain durable.

Verdicts retain the latest six entries, with trigger, transcript/reaction scores and the reference's skip, gap, error, rejection and clipped result strings. liveState and published live checkpoints expose them newest first.

Verification: 339 backend tests, 12 UI tests, typecheck and touched-file Prettier pass. Seven-kill dev acceptance passed at /private/tmp/cutsy-ui-review/run-Trw1rs/report.json: fresh fallback, two successful automatic renders, offline stop and zero owned survivors.
