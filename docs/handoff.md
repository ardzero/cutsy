# Backend B3b handoff

- Branch pc. B3a and profiles/creators/campaigns merge retained. Main untouched.
- B3b now runs native anonymous chat, durable speech, spike/phrase checks and independent judges in runLive.
- Automatic retained clips use the existing normal worker render lane and current creator/campaign options.
- WatchRuntime runs in the worker and consumes CreatorSignals across the service process boundary.
- Profiles drive automatic recording starts and offline stops; manual skip clears after all channels go offline.
- Twitch real check: tarik live, anonymous chat connected 20 seconds, 8 messages counted, no chat sent.
- Kick and YouTube native transports remain externally unverified; deterministic parser/reconnect tests pass.
- Dev HLS baseline: /private/tmp/cutsy-ui-review/run-9rsGKb/report.json.
- Automatic dev acceptance: /private/tmp/cutsy-ui-review/run-0kQlTz/report.json.
- Automatic acceptance uses fixture transcript/chat and mocked AI over real capture/worker/render processes.
- Watch started recording, score-95 automatic clip rendered, offline transition stopped recording, zero survivors.
- Full checks: 322 backend tests, 12 UI tests, typecheck and touched-file Prettier pass.
- Logs: /tmp/cutsy-b3b-{tests,ui,build}.log and /tmp/cutsy-b3b-auto-final.log.
- Existing missing-icon warning remains. No stable bundle run, UI edits, push, posting or paid AI calls.
- Remaining fidelity limits and function inventory: docs/b3-progress.md.
- Limits: one automatic candidate per check, approximate chunk-boundary loudness, no published verdict history.
- Legacy combined-evidence find_live_clips is superseded by independent judges, not separately ported.
- Historical recovery-window and maximum-recording-hours policies remain outstanding.
- Real local-ASR automatic selection is unverified; native Kick/YouTube chat needs provider checks when authorized.

- Campaign follow-up: CreatorSignals persists active-job campaign/options/settingsFor changes for later clips.
- Existing clips retain their option/tag/extras snapshots and private pinned logo copy during rerenders.
- Mid-recording switch and verifier-marker guard tests pass. Optional regroup hook supported; no worker grouping exists.
- Latest campaign-wired dev acceptance: /private/tmp/cutsy-ui-review/run-epjv7L/report.json, no survivors.
- Final suite: 322 backend, 12 UI, typecheck and touched-file Prettier pass.
