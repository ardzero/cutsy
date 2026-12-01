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

## Media findings
- Fixed probe ignoring display rotation, audio-track absence and unsupported resolutions. Rendering explicitly permits video-only sources. Mocked probe regression in media.test.ts.
- Fixed completed-download selection accepting source.log and partial intermediate files. Regression uses temporary files.
- Fixed preview accepting channel/playlist metadata and ignoring cancellation on a cached result. Mocked regression.
- Route ladder compared to reference: refusal retry, alternate clients/proxies, remembered route and cooldown already covered in jobs.test.ts. No new fixture.
- Unchecked: real provider/download behavior and rotation/HDR render output with native tools.

## Transcription findings
- Fixed model lookup before silence detection: empty/silent audio now returns no words even without installed models, as the reference does.
- Fixed cancellation swallowed when frame analysis returned empty audio. Checks run before/after analysis and before returning.
- Verified Arabic selection and unknown-language English fallback with audible input and missing-model tests. Chunk/token offsets already have exact speech-reference fixtures.
- Unchecked: native recognizer outputs across multiple real audio pieces; remote ASR remains excluded.

## Render findings
- Fixed final MP4 publication before cover creation. Both outputs are prepared first, cancellation checked, then promoted. Failed/cancelled cover generation removes temporary MP4 and cover, leaving no final MP4.
- Invalid/nonfinite/empty clip ranges fail before probing or writing captions.
- Mocked subprocess regression covers 0.1-second odd-sized video without audio, hardware failure followed by software success, cover failure and cancellation.
- Unchecked: native FFmpeg rendering of these inputs; HDR tone mapping is not implemented or verified; display rotation now affects geometry through media probe. Two-file promotion is not a filesystem transaction.

## Model/tool installation findings
- Fixed concurrent Tools instances racing over the same staging/partial files within one process. Installation ownership is shared by resolved destination. Local-server regression in tools.test.ts.
- Fixed speech readiness accepting tokens.txt without encoder/decoder/joiner: all three nonempty int8 model files are now required both before promotion and during readiness checks.
- Existing offline tests already cover interrupted downloads, checksum rejection, resumed ranges and replacement rollback.
- Unchecked: cross-process installer locking and actual disk-full writes. A failed promotion retains the previous installation through the existing rollback path.
- Missing: model removal RPC and active-recognizer removal guard. No removal action exists, so the reviewed application cannot remove a model while in use.

## Real media findings
- Approved video downloaded once through Media: 993.021 seconds, 1920x1080, formats 399+251, 62,468,650 bytes in 21.32 seconds. Preview returned title/uploader but no thumbnail; 3,612 English caption words fetched.
- Local transcription of seconds 0-150 returned 588 words in 13.92 seconds, spanning 0-149.92. Semantic/timing comparison pending.
- Real renders exposed bundled FFmpeg lacking AV1 decoding on this machine. Downloader now prefers AVC when available; AV1 fallback remains possible and is a limitation. Preserving the original download and preparing a local H.264 copy for remaining checks, without another download.
