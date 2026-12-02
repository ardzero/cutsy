# Backend B3c handoff

- Branch pc; main untouched. Started clean at 04000ec.
- 96f8008: one/two automatic candidates by interval; pending-command and same-check min-gap dedup.
- 141627a: exact complete PCM-second levels, partial seconds durably carried across reads/restarts.
- 3d001d7: six durable verdicts, exposed newest first by liveState.
- 1baa2bd: 30-minute historical cutoff, recording-hour bound, queued-source retention and 20-minute default buffer.
- Dev acceptance: /private/tmp/cutsy-ui-review/run-yhYStx/report.json.
- Acceptance requires two automatic score-positive clips and two successful renders; real growing HLS with mocked speech/judges. Watch start/stop passed, no survivors.
- No new PNGs; this run verifies the backend through the dev build.
- New tests cover PCM partial-read restart, two accepted picks plus an overlapping candidate, verdict persistence and fake-clock historical expiry.
- Still incomplete: six delayed recovery attempts and automatic fresh recording fallback after historical expiry.
- Verdict trigger labels, gap rejection and AI errors are not yet represented in history.
- The old function inventory is historical and cannot be read as an exhaustive completed parity audit.
- Combined find_live_clips is intentionally omitted: no Cutsy caller; independent judges implement live._ai_check.
- Native Kick/YouTube chat and real local-ASR automatic selection remain externally unverified.
- No UI edits, stable package, posting, push, paid AI or new real-service request.
