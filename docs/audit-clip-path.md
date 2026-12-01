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
- Decimal rounding outside find_clips formatting and _snap remains unchecked.
- Remaining unfixtured _snap, caption correction and listening edges.
- Media/transcription/render/model/tool limitations are listed with each finding below.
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

## Additional brain findings
- Fixed a concrete decimal tie discrepancy in _snap and picker timestamp formatting: 1.125 now rounds to 1.12 and 1.25 to 1.2, matching the reference. IEEE-754 rational rounding avoids treating 2.675 as an exact decimal tie. Regression in brain-flow.test.ts.
- The existing native-import test fixture now explicitly mocks AI readiness. Its queue expectations are unchanged; a new test proves missing setup queues nothing.

## Local real-media checks
- All five layouts render after local H.264 conversion. Original AV1 download retained outside the repository.
- 575 matched ASR words: median start difference 50 ms, p95 150 ms against YouTube captions. Normalized text similarity 97.6%; local ASR misidentifies a person's name as an acronym and merges one amount with the preceding word.
- Cover frames inspected: crop/gameplay lose screen context; facecam/podcast fall back to full-frame blur for this segment. Perceptual A/V sync remains unverified.
- Dev build succeeds with the existing missing-icon warning. Stable build not used.

## Verification limits and results
- Live verifier now allows an explicit cap up to 15 requests, reserves budget before concurrent calls and blocks further network calls on quota, billing or credential refusal. Offline regressions cover concurrency and billing status 400.
- Final automated checks after the isolation fix: 297 backend tests, 12 UI tests and typecheck pass.
- Native layout outputs are 1080x1920 with 20-second audio; video starts within one frame (33 ms) of audio. This is a timestamp check, not a perceptual sync sign-off.

## Real Gemini run and remaining quality gaps
- One isolated dev-app run processed seconds 0-900 with gemini-3.1-flash-lite, three requested clips, no translation. All three files completed and were copied outside the repo. The inherited verifier used 5-12-second target lengths, yielding short clips.
- Run isolation defect: camera detection constructed an unguarded AI client and sent one frame despite the audio/transcript-only scope. Eight requests were recorded by the guard; nine calls appear in usage including the camera request. This is not a clean scope/budget verification.
- Fixed that defect after the run: camera AI is disabled in live verification, generation rejects image payloads, default clients use the verifier, and clients in the same process/workspace share the request budget. Offline regression only; no second live run.
- Clip 1, 523.36-529.74, model score 80: incomplete quoted statement and a word crossing the cut. Not standalone.
- Clip 2, 748.66-761.34, score 85: complete announcement, but product spelling and title certainty need review.
- Clip 3, 841.66-852.40, score 75: unfinished last clause, word crossing cut, heading overstates a tentative claim. Not ready to share.
- Reviewed first/last frames. No perceptual A/V sync sign-off. AI proofread captions can still exceed the cut: the reference listen filter also admits words by start time only. No speculative semantic-boundary policy change made here.
- Owned app processes exited and verifier cleanup removed its temporary Keychain item. The key file remains. No third-party media/transcripts/frames were committed.

- Final dev rebuild after the isolation fix succeeds; missing-icon warning remains. Live output was generated before that fix and before the final rounding change. No additional live calls were made.
