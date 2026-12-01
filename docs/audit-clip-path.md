# Clip-path orchestration audit

## Fixed
- brain: empty-object manual descriptions now retry before falling back. Regression in description.test.ts.
- brain: unreadable/schema-invalid replies retry the same model and retain usage. Busy models immediately fall back. ai-client.test.ts. Existing model-order expectation explicitly changed from first/second to first/first.
- brain: imports previously queued without checking AI setup or a recent provider failure. All three import RPC paths now call requireReady; recent trouble triggers a probe. ai-status.test.ts.
- brain: exhausted provider refusal now queues a local notice and remote alert outbox item, throttled to half-hour intervals. Alert failure cannot break the job. Mocked ai-status.test.ts.

## Checked without changes
- brain: force, no speech and all-window failure already covered in brain-flow.test.ts; no duplicate fixture work.
- brain: english_captions and listen preserve local fallback and propagate cancellation; existing translation/listen tests cover their fixtures.

## Unchecked
- Exact decimal rounding ties in find_clips formatting and _snap.
- Remaining unfixtured _snap, caption correction and listening edges.
- media download/routes/probe/preview; transcribe orchestration; render orchestration; fetch_model/tools install failures and concurrency.
- Pre-start probe for automated creator jobs and live recording is outside the import RPC wiring reviewed here.
