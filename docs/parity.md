# reference local parity

Frozen source: `9bfd8818ed2399b580c5a0d499a5288d94afe7b9`. All rows in scope. Feature status uses working, fixture-tested only, missing or deferred; implementation is not verification. Function audit is still being reconciled and must not be treated as completed.

| ID  | Feature                                                    | Reference source                                    | Status              | Verification                                                                                                                                        |
| --- | ---------------------------------------------------------- | --------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 | URL import, validation, metadata and previews              | studio/media.py, safe.py                            | fixture-tested only | YouTube/Twitch/Kick fixtures, reject other/private network URLs                                                                                     |
| P02 | File import and multi-import queue                         | studio/server.py, jobs.py                           | missing             | Native picker, multiple local videos                                                                                                                |
| P03 | Download retries, sections, thumbnails, subtitles          | studio/media.py                                     | fixture-tested only | Mock yt-dlp metadata/progress and section offsets                                                                                                   |
| P04 | English/Arabic ASR and model lifecycle                     | studio/transcribe.py, fetch_model.py, asr_worker.py | fixture-tested only | Native WAV fixtures, timing/chunk offsets, unload/download/remove                                                                                   |
| P05 | AI providers, discovery, key tests and aliases             | studio/ai.py                                        | fixture-tested only | 17 providers through three protocols, discovery and refused-key fixtures                                                                            |
| P06 | JSON parsing, retry/fallback, usage accounting             | studio/ai.py, brain.py, usage.py                    | fixture-tested only | SSE/tool arguments, invalid schemas, Retry-After/daily limits                                                                                       |
| P07 | AI clip picking, windows, sentence snaps, dedup, force     | studio/brain.py                                     | fixture-tested only | Transcript fixtures, no-AI and no-speech cases                                                                                                      |
| P08 | Hooks, titles, description, hashtags and game rules        | studio/brain.py, games.py, hashtags.py              | fixture-tested only | Bound text, strip links, campaign/game tags                                                                                                         |
| P09 | Loudness/chat and independent live judges                  | studio/brain.py, live.py                            | deferred            | B3 owns live implementation and verification.                                                                                                       |
| P10 | Gemini listening, word timing and proofreading             | studio/ai.py, brain.py                              | fixture-tested only | Audio/Interactions HTTP fixtures and failure fallback                                                                                               |
| P11 | Caption cleanup, translation and romanization              | studio/brain.py, roman.py                           | fixture-tested only | All CAP_LANGS and KEEP_LANGS with script/time preservation                                                                                          |
| P12 | ASS captions, templates, hooks and emoji                   | studio/render.py                                    | working             | Python differential ASS and packaged preset frames; bundled Fluent emoji; system-font emoji fallback omitted on macOS                               |
| P13 | Editable caption templates and live previews               | studio/templates.py                                 | working             | Full Look schema, presets, migration, CRUD/default/duplicate, sample sources and rendered previews; Styles/editor 1:1 UI is group 1b                |
| P14 | Blur/crop/gameplay/facecam layouts                         | studio/render.py, facecam.py                        | working             | Native offline detector, validated image answers, measured borders and automatic sample camera; NASA portrait tolerance and rendered camera fixture |
| P15 | Podcast split, face tracking and shot changes              | studio/split.py, facecam.py                         | working             | Exact plan/graph/crop/shot fixtures, OpenCV pixel fixtures, rendered split-to-full cut                                                              |
| P16 | Ad segment skipping and relay                              | studio/adskip.py                                    | fixture-tested only | Exact HLS range/discontinuity output; authenticated loopback relay with mocked upstream; no live Twitch request                                     |
| P17 | Static-screen/motion quality filtering                     | studio/quality.py                                   | working             | Frozen quality decisions; synthetic static clip rejected; skipStatic defaults false, matching reference                                             |
| P18 | Durable jobs, progress, cancellation, retry/restart        | studio/jobs.py, load.py                             | working             | Progressive checkpoints, quick/heavy lanes, load admission, leases, cancel/drop/retry and packaged lifecycle verified; external services mocked     |
| P19 | Clip edit, duplicate, trim, captions, restyle/render       | studio/jobs.py, server.py                           | working             | Typed edits/duplicate/autosave, correction/translation caches and packaged concurrent remake verified; AI fixtures only                             |
| P20 | Library, download/open, search, source retention           | studio/jobs.py, server.py                           | working             | Public snapshots, safe owned deletion, opt-in lossless/FFT retention and shrinking; remote previews/download routes fixture-tested                  |
| P21 | Creators, channels, language, game and settings            | studio/creators.py, profiles.py                     | fixture-tested only | CRUD, normalized channel links, activity log                                                                                                        |
| P22 | Live detection, auto recording and watch rules             | studio/live.py, profiles.py                         | deferred            | B3 owns live implementation and verification.                                                                                                       |
| P23 | Rolling buffer and recording                               | studio/live.py, capture.py                          | deferred            | B3 owns live implementation and verification.                                                                                                       |
| P24 | Live chat signals Twitch/Kick/YouTube                      | studio/live.py                                      | deferred            | B3 owns live implementation and verification.                                                                                                       |
| P25 | Manual mid-stream clip and AI live clipping                | studio/live.py, brain.py                            | deferred            | B3 owns live implementation and verification.                                                                                                       |
| P26 | Live crash recovery and resume                             | studio/live.py, recorder.py                         | deferred            | B3 owns live implementation and verification.                                                                                                       |
| P27 | Discover live, games, famous and search                    | studio/discover.py, profiles.py                     | fixture-tested only | Recorded GraphQL/public responses and cache errors                                                                                                  |
| P28 | Public Content Rewards list/details                        | studio/campaigns.py                                 | fixture-tested only | Next payload parsing, stale cache and changed site                                                                                                  |
| P29 | Campaign library, briefs, rules and logos                  | studio/creators.py, campaigns.py                    | fixture-tested only | CRUD, parse brief, logo and creator assignment                                                                                                      |
| P30 | Campaign auto-post rules and clip extras                   | studio/creators.py, posting.py                      | deferred            | Posting deferred by user.                                                                                                                           |
| P31 | YouTube OAuth, token refresh and account removal           | studio/accounts.py                                  | deferred            | Posting deferred by user.                                                                                                                           |
| P32 | Instagram/Facebook login and token lifecycle               | studio/accounts.py                                  | deferred            | Posting deferred by user.                                                                                                                           |
| P33 | TikTok OAuth/PKCE and creator capabilities                 | studio/accounts.py                                  | deferred            | Posting deferred by user.                                                                                                                           |
| P34 | Public expiring Instagram clip delivery                    | studio/accounts.py, server.py                       | deferred            | Posting deferred by user.                                                                                                                           |
| P35 | YouTube resumable upload and processing                    | studio/accounts.py, posting.py                      | deferred            | Posting deferred by user.                                                                                                                           |
| P36 | Instagram container/upload/publish/status                  | studio/accounts.py                                  | deferred            | Posting deferred by user.                                                                                                                           |
| P37 | TikTok chunk upload/status and privacy                     | studio/accounts.py                                  | deferred            | Posting deferred by user.                                                                                                                           |
| P38 | Posting queue, schedule, spacing and daily caps            | studio/posting.py                                   | deferred            | Posting deferred by user.                                                                                                                           |
| P39 | Creator/campaign automatic posting                         | studio/posting.py, creators.py                      | deferred            | Posting deferred by user.                                                                                                                           |
| P40 | Post views, processing/deleted checks and history          | studio/posting.py, accounts.py                      | deferred            | Posting deferred by user.                                                                                                                           |
| P41 | Provider configuration and usage views                     | studio/ai.py, usage.py                              | fixture-tested only | Keys never roundtrip, day/purpose/creator totals                                                                                                    |
| P42 | Storage info/move/cleanup and disk pressure                | studio/storage.py, jobs.py                          | fixture-tested only | Restart migration, retained assets, failure rollback                                                                                                |
| P43 | In-app notifications and native notifications              | studio/notices.py, alerts.py                        | fixture-tested only | Read/unread/persist and opt-in native permission                                                                                                    |
| P44 | Discord/Telegram alerts, digest and awake state            | studio/alerts.py                                    | fixture-tested only | Mock transports only, no real messages                                                                                                              |
| P45 | Update detection, idle install and rollback                | studio/updates.py                                   | fixture-tested only | Local update fixture, integrity and failed launch rollback                                                                                          |
| P46 | First run, themes, keyboard and error/empty/loading states | studio/web/ app workflows                           | missing             | ui-sdk agent/keyboard tests and packaged UI                                                                                                         |
| P47 | About, licenses, source and third-party supply chain       | studio/LICENSE, fonts/, emoji/, models/             | missing             | Bundle inspection and artifact manifest                                                                                                             |

Excluded: multi-user/auth/admin, email/feedback/support/marketing, Docker/Postgres, remote ASR and server recorder deployment. Native Windows/Linux builds and signing/notarization need external environments/credentials; platform adapters remain isolated. Real OAuth/posting/alerts/updates are fixture-tested until user configuration at handoff.

## Screen parity against frozen web/index.html

Native title-bar clearance, Sora and minimum readable text sizes intentionally differ. Monochrome Glassrune tokens replace reference's palette. Screens remain partial until their interactions and all states match.

| Screen                          | Status      | Remaining                                                                        | Verification                                                                        |
| ------------------------------- | ----------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Shell/sidebar                   | In progress | Discover suggestions, More menu, connect-apps dialog                             | Unit collapse/shortcuts; first packaged screenshots in /private/tmp/cutsy-ui-review |
| All videos                      | In progress | Attachment drafts, creator/campaign defaults, filters and remaining bulk actions | Real fixture source/clip thumbnails and inline imports; packaged dialog bounds      |
| Home                            | In progress | Live feeds, campaigns and activity tiles                                         | Hero/composer ported, packaged capture                                              |
| Streamers                       | Pending     | Upstream layout, discover and details                                            | Existing creator form tests only                                                    |
| Campaigns                       | Pending     | Full port and data integration                                                   | Not verified                                                                        |
| Schedule                        | Pending     | Full port and queue integration                                                  | Not verified                                                                        |
| Styles                          | Pending     | Full port and renderer parity                                                    | Not verified                                                                        |
| Clip editor                     | Pending     | Upstream layout and full editing behavior                                        | Existing implementation retained                                                    |
| Settings/AI/storage/About       | Pending     | Upstream layout and remaining backend features                                   | Existing key secrecy test only                                                      |
| First run/updates/notifications | Pending     | Full port and native checks                                                      | Not verified                                                                        |

## Packaged evidence, 2026-12-01

The full parity scope remains unfinished. This evidence verifies the core slice only, with a local fixture AI transport, not a real provider.

- Latest stable macOS package imported the synthetic speech file, ran the pinned sherpa model, produced 23 word timestamps, selected one clip through two fixture AI calls and rendered a playable MP4. Evidence: `/private/tmp/cutsy-production-check/core-report.json`.
- The packaged editor opened the result with video readyState 4. Changing Post title and pressing Save and render produced revision 2 with renderedRevision 2 and a new output file. Evidence: `/private/tmp/cutsy-ui-review/core-edit-report.json`.
- Shared dialog measurements assert horizontal center and window containment for content, title and footer at minimum/default/large window sizes. The OS caps the requested large height to the available display.
- Contrast probe composites computed ancestor backgrounds against the declared theme base, checks normal/focus text, icons and input colors, and reports disabled controls separately. Native backdrop, hover/pressed and arbitrary video pixel contrast remain unverified.
- Glass/vibrancy remains unverified. Source-default tokens and native code match Glassrune; the user should judge the native result by eye. No reference theme preferences were changed.

<!-- BEGIN BACKEND AUDIT -->

## Frozen backend function audit

Inventory generated from the frozen source AST, including nested functions and methods, on 2026-12-01. Ported means a direct behavioral port with current synthetic differential coverage, not complete feature/service verification. Missing includes existing approximations that do not yet satisfy the function. Intentional differences retain the reason below. P07/P08/P10/P11 are fixture-tested only until their complete function groups and packaged checks pass. Rows not revisited below remain unverified, even where an implementation exists.

Source root: See NOTICE for the frozen reference source. . TS targets below are relative to `src/bun/backend/`.

### ai.py

| Frozen function (source line) | Status                  | Target / evidence / remaining work                                                                                                                          |
| ----------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_file` (61)                  | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_from_dashboard` (65)        | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `current` (81)                | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `provider` (91)               | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `models` (95)                 | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `key` (99)                    | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `label` (103)                 | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `base_url` (107)              | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `ready` (112)                 | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `public` (117)                | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `save` (128)                  | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `remove_key` (163)            | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `list_models` (177)           | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_usable` (218)               | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_usable.ask` (229)           | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_writes_text` (257)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_rank` (262)                 | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `recommended` (274)           | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `test` (279)                  | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `AIError.__init__` (305)      | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `Unreadable.__init__` (313)   | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `is_busy` (321)               | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `explain` (326)               | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `note_problem` (352)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `clear_problem` (359)         | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `asked_wait` (363)            | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_fail` (375)                 | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_json_schema` (383)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_wrapped` (392)              | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_json_chunks` (397)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_parse` (425)                | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `call` (457)                  | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_env_list` (475)             | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_env_is_current` (479)       | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `can_hear` (486)              | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `audio_models` (491)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `fix_models` (498)            | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `fix_thinking` (503)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `timing_model` (508)          | Intentionally different | Optional CUTSY_AI_TIMING_MODEL, Gemini-only and key-required; no model is enabled by default. Desktop Keychain replaces upstream environment-key matching.  |
| `hear` (513)                  | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `word_times` (521)            | Ported                  | ai/timing.ts: Interactions body, validated annotations, token accounting; Python fixture and packaged loopback verified. No live timing-model verification. |
| `see` (548)                   | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_gem` (597)                  | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_media_parts` (602)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_gemini` (610)               | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_openai_body` (639)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_from_events` (662)          | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_openai` (690)               | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |
| `_anthropic` (711)            | Missing                 | ai.ts and ai/: protocols and retries exist; discovery, availability probes and model-policy details still need porting                                      |

### brain.py

| Frozen function (source line)    | Status                  | Target / evidence / remaining work                                                                                                                            |
| -------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_rules` (106)                   | Ported                  | brain.ts:rules; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                                       |
| `_focus` (120)                   | Ported                  | brain/text.ts:focusNote; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                              |
| `_safe` (141)                    | Ported                  | brain/text.ts:safeText; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                               |
| `_text` (146)                    | Ported                  | brain/text.ts:postText; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                               |
| `hook_text` (156)                | Ported                  | brain/text.ts:hookText; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                               |
| `_num` (170)                     | Ported                  | brain/signals.ts:number; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                              |
| `_fmt` (178)                     | Ported                  | brain.ts:formattedLines; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                              |
| `_tidy` (183)                    | Ported                  | brain/text.ts:tidy; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                                   |
| `_same_word` (205)               | Ported                  | brain/text.ts:sameWord; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                               |
| `_overlaps` (211)                | Ported                  | brain.ts:findClips inline overlap guard; tests/brain-flow.test.ts (upstream outputs). Full milestone/provider verification remains pending.                   |
| `make_lines` (215)               | Ported                  | brain/signals.ts:makeLines; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                           |
| `make_lines.flush` (219)         | Ported                  | brain/signals.ts:makeLines local flush helper; existing differential line fixtures                                                                            |
| `loud_zscore` (239)              | Ported                  | brain/signals.ts:loudZscore; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                          |
| `retry_wait` (252)               | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `ask_ai` (269)                   | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `_provider_trouble` (310)        | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `sentence_ends` (331)            | Ported                  | brain/signals.ts:sentenceEnds; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                        |
| `_snap` (343)                    | Ported                  | brain/signals.ts:snapTimes; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                           |
| `require_ai` (383)               | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `_game_rules` (395)              | Ported                  | brain/text.ts:gameRules; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                              |
| `find_clips` (411)               | Ported                  | brain.ts:findClips; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                                   |
| `find_live_clips` (464)          | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `_items` (483)                   | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `_first` (488)                   | Ported                  | brain/description.ts:firstItem; first object from list or dictionary                                                                                          |
| `_one_prompt` (495)              | Ported                  | brain/description.ts: prompt assembly; exact frozen Python prompt fixtures                                                                                    |
| `describe` (503)                 | Ported                  | brain/description.ts:describeClip(manual), typed clipDescription RPC; tests/description.test.ts, frozen Python prompts and outputs                            |
| `post_text` (531)                | Ported                  | brain/description.ts:describeClip(refresh), typed clipDescription RPC; sparse/empty answers rejected; posting itself remains deferred                         |
| `look_for_facecam` (579)         | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `judge_transcript` (621)         | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `judge_signals` (641)            | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `_quiet` (725)                   | Ported                  | brain/alignment.ts:quiet; tests/alignment.test.ts (frozen Python outputs). Audio-listening pipeline integration remains pending.                              |
| `_phrase_words` (737)            | Ported                  | brain/alignment.ts:phraseWords; tests/alignment.test.ts (frozen Python outputs). Audio-listening pipeline integration remains pending.                        |
| `_place` (757)                   | Ported                  | brain/alignment.ts:placeWords/matchingBlocks; brain/listen.ts; long repetitive token policy and existing anchor fixtures                                      |
| `fix_heard` (837)                | Ported                  | brain/proofread.ts:fixHeard/applyProofread; pipeline/prepare.ts; frozen passage and Unicode decimal fixtures                                                  |
| `word_times` (907)               | Intentionally different | ai/timing.ts: three attempts, one-hour daily-limit cooldown, cancellation-aware delays; omit the pointless final sleep after all attempts fail.               |
| `looks_hinglish` (941)           | Missing                 | No equivalent complete behavior yet; implement in its parity milestone.                                                                                       |
| `can_listen` (952)               | Ported                  | ai.ts:canHear, called by brain/listen.ts and pipeline.ts; protocol capability tests.                                                                          |
| `listen` (957)                   | Ported                  | brain/listen.ts; tests/listen.test.ts (frozen Python prompts/output). Gemini real-service verification and optional word-timing model remain pending.         |
| `needs_translation` (1033)       | Ported                  | brain/translation.ts:needsTranslation; tests/translation.test.ts. Full milestone/provider verification remains pending.                                       |
| `_spread` (1039)                 | Ported                  | brain/translation.ts:spread; tests/translation.test.ts (upstream outputs). Full milestone/provider verification remains pending.                              |
| `_spread_by_length` (1079)       | Ported                  | brain/translation.ts:spreadByLength; tests/translation.test.ts (upstream outputs). Full milestone/provider verification remains pending.                      |
| `translate_captions` (1093)      | Ported                  | brain/translation.ts:translateCaptions; tests/translation.test.ts (upstream prompts/output). Full milestone/provider verification remains pending.            |
| `translate_caption_words` (1116) | Ported                  | brain/translation.ts:translateCaptionWords; tests/translation.test.ts (shape/fallback). Full milestone/provider verification remains pending.                 |
| `english_captions` (1140)        | Ported                  | brain/translation.ts:englishCaptions; tests/translation.test.ts; actual YouTube supplier still missing. Full milestone/provider verification remains pending. |
| `fix_caption_words` (1160)       | Ported                  | brain.ts:cleanCaptions; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                               |
| `_fix_caption_words` (1167)      | Ported                  | brain.ts:cleanCaptions; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate.                               |

### usage.py

| Frozen function (source line) | Status                  | Target / evidence / remaining work                                 |
| ----------------------------- | ----------------------- | ------------------------------------------------------------------ |
| `set_context` (17)            | Ported                  | usage.ts:usageContext AsyncLocalStorage, worker-scoped attribution |
| `record` (22)                 | Ported                  | usage.ts:UsageLedger.record and AIClient usage accounting          |
| `forget` (35)                 | Intentionally different | Multi-user account deletion is excluded.                           |
| `forget_all` (39)             | Intentionally different | Multi-user account deletion is excluded.                           |
| `_day` (44)                   | Ported                  | usage.ts:day, local calendar day in summary                        |
| `_tokens` (48)                | Ported                  | usage.ts:input + output aggregation                                |
| `brief` (52)                  | Ported                  | usage.ts:UsageLedger.brief, maintenance RPC                        |
| `summary` (70)                | Ported                  | usage.ts:UsageLedger.summary/overview, maintenance RPC             |

### media.py

| Frozen function (source line)      | Status                  | Target / evidence / remaining work                                                                                               |
| ---------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `_routes` (28)                     | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `_yt` (38)                         | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `is_youtube` (84)                  | Ported                  | media/captions.ts:isYoutube; platform URL tests.                                                                                 |
| `youtube_paused` (90)              | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `check_youtube` (94)               | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `note_refusal` (100)               | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `site_allowed` (105)               | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `run` (116)                        | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `_Quiet.debug` (128)               | Intentionally different | Standalone yt-dlp subprocess replaces the Python yt_dlp logger; no Python runtime ships.                                         |
| `_Quiet.info` (129)                | Intentionally different | Standalone yt-dlp subprocess replaces the Python yt_dlp logger; no Python runtime ships.                                         |
| `_Quiet.warning` (130)             | Intentionally different | Standalone yt-dlp subprocess replaces the Python yt_dlp logger; no Python runtime ships.                                         |
| `_Quiet.error` (131)               | Intentionally different | Standalone yt-dlp subprocess replaces the Python yt_dlp logger; no Python runtime ships.                                         |
| `_ydl` (134)                       | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `_video_format` (142)              | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `_biggest` (146)                   | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `info` (154)                       | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `info.work` (156)                  | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `youtube_words` (165)              | Ported                  | media.ts:youtubeWords and media/captions.ts:selectSpokenTrack; frozen track-selection fixtures; real YouTube service unverified. |
| `youtube_words.work` (171)         | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `youtube_english_words` (193)      | Ported                  | media.ts:youtubeWords(english) and selectEnglishTrack; frozen selection fixtures; real YouTube service unverified.               |
| `youtube_english_words.work` (199) | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `_caption_words` (215)             | Ported                  | media/captions.ts:captionWords; tests/youtube-captions.test.ts (frozen Python output).                                           |
| `_oembed` (241)                    | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `preview` (258)                    | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `save_thumb` (294)                 | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `download_audio` (316)             | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `download_audio.hook` (318)        | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `download_audio.work` (323)        | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `download` (331)                   | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `download.work` (333)              | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `download_section` (341)           | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `download_section.work` (351)      | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `find_offset` (358)                | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `probe` (371)                      | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `extract_audio` (388)              | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `load_audio` (395)                 | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |
| `loudness_per_second` (404)        | Missing                 | media.ts: import/download/probe/audio/thumbnail exist; routes, transcripts, sections and matching are incomplete                 |

### render.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                                    |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------------------- |
| `_Font.__init__` (37)         | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_Font.get` (53)              | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_Font.em` (58)               | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_Font.width` (61)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_Font.cap_shift` (71)        | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `emoji_font` (83)             | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_emoji_file` (89)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `split_hook` (97)             | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `emoji_png` (103)             | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_split_lines` (140)          | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_split_lines.go` (144)       | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `install_fonts` (158)         | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_ts` (174)                   | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_clean` (180)                | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_key` (184)                  | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_groups` (188)               | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `geometry` (201)              | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `hook_scale` (221)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_hook_events` (227)          | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_hook_events.widths` (249)   | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_bgr` (294)                  | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_cap_style` (298)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_round_box` (310)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_in_script` (321)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_placed` (327)               | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_placed.at` (330)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `build_ass` (352)             | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `build_ass.line` (416)        | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_filter` (511)               | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_hook_y` (542)               | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_even` (550)                 | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `cam_plan` (554)              | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `needed_height` (576)         | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `needed_height.want` (584)    | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `cam_frame` (603)             | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `cam_filter` (630)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_logo` (656)                 | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `render_clip` (673)           | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |
| `_render_in` (733)            | Missing | render.ts: basic ASS and vertical layouts exist, but full templates/layouts/emoji behavior is missing |

### transcribe.py

| Frozen function (source line)  | Status                  | Target / evidence / remaining work                                                                                                                                         |
| ------------------------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_Pool.__init__` (36)          | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_pool` (45)                   | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `unload` (59)                  | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `model_ready` (81)             | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_model_files` (85)            | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_sherpa` (99)                 | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_load_sherpa` (108)           | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_load_sherpa.forget` (127)    | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_load_sherpa.load_from` (132) | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_new` (170)                   | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_take` (188)                  | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_take_now` (210)              | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_give_back` (215)             | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_recognizer` (219)            | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_chunks` (226)                | Ported                  | speech/chunks.ts: quietest 50 ms frame in 12–24 seconds; frozen Python differential outputs include 35 minutes.                                                            |
| `_words` (253)                 | Intentionally different | speech.ts: punctuation, Arabic marks, fixed 120 ms tail and final clamp match Python fixtures; mismatched token/timestamp arrays are rejected rather than silently zipped. |
| `decode_pieces` (279)          | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `_remote_ok` (298)             | Intentionally different | Remote ASR is explicitly excluded.                                                                                                                                         |
| `_decode_remote` (302)         | Intentionally different | Remote ASR is explicitly excluded.                                                                                                                                         |
| `transcribe` (323)             | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |
| `transcribe.decode` (340)      | Missing                 | speech.ts: native decoding and timestamps exist, but VAD/chunk/recognizer lifecycle behavior is incomplete                                                                 |

### fetch_model.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                                  |
| ----------------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `known` (42)                  | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `label` (46)                  | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `folder` (50)                 | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `ready` (54)                  | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `status` (62)                 | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `ensure` (67)                 | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `_save` (85)                  | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `_fetch` (99)                 | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `start` (140)                 | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `start.run` (146)             | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `remove` (158)                | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |
| `main` (178)                  | Missing | tools.ts: generic pinned installer exists; Arabic and full model management behavior are incomplete |

### tools.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                                              |
| ----------------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `_places` (21)                | Missing | tools.ts: pinned native installer replaces ad hoc tool acquisition; complete platform tool discovery is missing |
| `setup` (48)                  | Missing | tools.ts: pinned native installer replaces ad hoc tool acquisition; complete platform tool discovery is missing |
| `missing` (68)                | Missing | tools.ts: pinned native installer replaces ad hoc tool acquisition; complete platform tool discovery is missing |
| `explain` (76)                | Missing | tools.ts: pinned native installer replaces ad hoc tool acquisition; complete platform tool discovery is missing |

### jobs.py

| Frozen function (source line)   | Status  | Target / evidence / remaining work                                                                              |
| ------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `_FairQueue.__init__` (21)      | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_FairQueue._room` (32)         | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_FairQueue.done` (39)          | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_FairQueue.put` (44)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_FairQueue.get` (56)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_FairQueue.ahead` (84)         | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `clean_options` (120)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `job_dir` (157)                 | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `public` (164)                  | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `save` (182)                    | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_put_in_place` (199)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_set` (223)                    | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `cancel` (235)                  | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_remap` (247)                  | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_load_file` (256)              | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `load_user` (303)               | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `load_all` (309)                | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `all_jobs` (315)                | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `list_jobs` (321)               | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `get` (327)                     | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `busy_count` (333)              | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `waiting_total` (338)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `queue_epoch` (342)             | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `running_now` (346)             | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `create` (350)                  | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `enqueue` (397)                 | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `submit` (402)                  | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `submit_live` (407)             | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_live_worker` (413)            | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `delete` (422)                  | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_tags` (433)                   | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `update_text` (443)             | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `copy_clip` (477)               | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `restyle` (497)                 | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `request_render` (526)          | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `clean_hashtags` (568)          | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `save_post_text` (578)          | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `spoken_in` (601)               | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_f` (611)                      | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_clip_sound` (623)             | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `shows` (638)                   | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_listen` (647)                 | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `can_listen` (683)              | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_speech` (692)                 | Missing | Partial: exactYoutubeClip chooses installed spoken-language models; general speech selection still pending.     |
| `_cam_box` (702)                | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `sources_of` (722)              | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `render_one` (738)              | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_wait_for_clips` (865)         | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_english_part` (890)           | Ported  | pipeline.ts:englishPart; tests/pipeline-captions.test.ts (one fetch per video).                                 |
| `_source_files` (907)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `tidies_sources` (917)          | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `slim` (924)                    | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `shrink_stretches` (992)        | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `housekeep` (1021)              | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_housekeeping_loop` (1064)     | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_piece_again` (1082)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_fetch_piece` (1106)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_fetch_piece_once` (1123)      | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_covers` (1161)                | Ported  | media/captions.ts:covers; used before accepting borrowed transcripts.                                           |
| `_facecam` (1169)               | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_run_job` (1189)               | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_run_job.got` (1253)           | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_run_job.whole_video` (1282)   | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_run_job.make` (1305)          | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_run_job.hear` (1378)          | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_run_job.hear.tp` (1383)       | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_worker` (1506)                | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `_pick_up_after_restart` (1560) | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |
| `start` (1572)                  | Missing | pipeline.ts/service.ts/store.ts: persistent core job flow exists; full upstream function behavior is incomplete |

### creators.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                                                                                 |
| ----------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_root` (14)                  | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `clean_hook` (43)             | Ported  | shared/clip-text.ts: Python differential fixtures; manual hook options preserve links/mentions. Creator inheritance still pending.                 |
| `clean_description` (49)      | Ported  | shared/clip-text.ts: preserves line breaks, links/mentions, Unicode-aware limits; Python differential fixtures. Creator inheritance still pending. |
| `platform_key` (58)           | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `channel_link` (70)           | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_fix` (95)                   | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `brief_tags` (158)            | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_rules` (167)                | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `settings_for` (185)          | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_campaign` (194)             | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_autopost` (227)             | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_autopost.num` (232)         | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_lib_dir` (249)              | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `lib_all` (253)               | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_lib_write` (266)            | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_lib_import` (281)           | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `campaign` (300)              | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `lib_add` (305)               | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `lib_edit` (326)              | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `lib_drop` (358)              | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `lib_logo_dir` (377)          | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `lib_set_logo` (383)          | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `add_campaign` (397)          | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `edit_campaign` (414)         | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `drop_campaign` (419)         | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `root` (436)                  | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_clean` (442)                | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_mine` (507)                 | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `forget` (523)                | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `all_creators` (529)          | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `get` (533)                   | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `_write` (540)                | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `create` (552)                | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `update` (566)                | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `tag_list` (583)              | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `with_tags` (593)             | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `logo_path` (600)             | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `clip_extras` (608)           | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `set_logo` (620)              | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `set_profiles` (625)          | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `log` (645)                   | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |
| `read_log` (664)              | Missing | service.ts: generic entity CRUD exists; creator rules/live configuration behavior is incomplete                                                    |

### templates.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                                       |
| ----------------------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `_look` (32)                  | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_hex` (68)                   | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_num` (73)                   | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_pct` (80)                   | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `clean_look` (90)             | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_cam` (123)                  | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `legacy` (135)                | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_name` (140)                 | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_file` (144)                 | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_read` (148)                 | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_write` (165)                | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `all_templates` (176)         | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_sample_cam_quiet` (189)     | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `default_id` (197)            | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `get` (203)                   | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `pick` (212)                  | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `add` (224)                   | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `edit` (237)                  | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `drop` (250)                  | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `set_default` (260)           | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `for_legacy` (268)            | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_job_sources` (290)          | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `sample_videos` (301)         | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `video_thumb` (319)           | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `_picked` (337)               | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `pick_sample` (342)           | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `sample_v` (356)              | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `sample` (362)                | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `sample.make` (388)           | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `sample_cam` (419)            | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |
| `label` (440)                 | Missing | service.ts/render.ts: generic entity persistence/basic style exists; full template semantics are missing |

### storage.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                              |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------------- |
| `_size` (20)                  | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `used_bytes` (31)             | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `drive_of` (38)               | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `full_message` (43)           | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `shutil_free` (54)            | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `pending` (59)                | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `info` (69)                   | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `open_folder` (83)            | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `pick_folder` (98)            | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `change` (109)                | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |
| `cancel_change` (145)         | Missing | store.ts/service.ts: disk stats and folder selection exist; migration/retention/cleanup missing |

### notices.py

| Frozen function (source line) | Status | Target / evidence / remaining work                            |
| ----------------------------- | ------ | ------------------------------------------------------------- |
| `add` (15)                    | Ported | notices.ts:Notices.add, durable notices and ref deduplication |
| `add.run` (20)                | Ported | notices.ts:Notices.add transaction                            |
| `mine` (39)                   | Ported | notices.ts:Notices.mine via maintenance RPC                   |
| `unread` (49)                 | Ported | notices.ts:Notices.unread, direct SQLite count replaces cache |
| `read_all` (62)               | Ported | notices.ts:Notices.readAll via maintenance RPC                |

### config.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                               |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| `_load_dotenv` (11)           | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `_keep` (29)                  | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `_secret` (38)                | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `_read_secret` (43)           | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `_move_folder` (60)           | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `_data_folder` (97)           | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `user_dir` (160)              | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `_limit` (187)                | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `ai_key` (233)                | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `ai_ready` (237)              | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `smtp_password` (254)         | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `google_client` (259)         | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |
| `_read_google_client` (264)   | Missing | service.ts/settings: initial configuration exists; complete upstream setting behavior is missing |

### load.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                                 |
| ----------------------------- | ------- | -------------------------------------------------------------------------------------------------- |
| `_mach_numbers` (25)          | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |
| `_cpu_times` (45)             | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |
| `_ram_free_gb` (65)           | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |
| `_watch` (89)                 | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |
| `start` (118)                 | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |
| `busy` (126)                  | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |
| `disk_full` (134)             | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |
| `state` (139)                 | Missing | store.ts: restart reconciliation exists; scheduling/load and process behavior need full audit/port |

### roman.py

| Frozen function (source line) | Status | Target / evidence / remaining work                                                                                      |
| ----------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| `has_hindi` (33)              | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `needs_roman` (37)            | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `drawable` (44)               | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `_letters` (66)               | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `_korean` (81)                | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `_word` (89)                  | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `_urdu_word` (171)            | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `to_roman` (245)              | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `unicodedata_nfc` (261)       | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `words` (266)                 | Ported | brain/roman.ts; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |

### games.py

| Frozen function (source line) | Status  | Target / evidence / remaining work                                                                                              |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `_norm` (61)                  | Missing | No equivalent complete behavior yet; implement in its parity milestone.                                                         |
| `detect` (65)                 | Missing | No equivalent complete behavior yet; implement in its parity milestone.                                                         |
| `name_of` (78)                | Ported  | brain/text.ts:gameName; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |
| `tags_of` (89)                | Ported  | brain/text.ts:gameTags; tests/brain-parity.test.ts and tests/brain-flow.test.ts. Native/provider verification remains separate. |

<!-- END BACKEND AUDIT -->

### Brain audit verification update, 2026-12-01

- Pure function fixtures were generated by the frozen Python reference in its external venv. The app and normal test suite use only committed JSON and TypeScript. Fixtures cover 15 multilingual strings, 24 snap cases, loudness/line/sentence boundaries, caption similarity and post cleanup.
- A 35-minute Python/TS differential fixture compares the exact prompts and selected clip objects across three overlapping windows, with the middle window failing. Cancellation, malformed individual candidates, force/Arabic/game/focus rules and caption rewrite guards have dedicated tests.
- The latest stable packaged worker passed real ASR on a 37-second repeated openly licensed speech fixture (one clip, 24 caption words, two fixture AI calls). `/private/tmp/cutsy-production-check/core-report.json`.
- The packaged worker also passed a 2102-second synthetic tone/video and checkpointed transcript fixture: three AI windows, an intentionally failed middle window, two caption calls and two rendered clips. `/private/tmp/cutsy-production-check/long-core-report.json`. This deliberately bypasses long-form ASR and does not verify real AI picking quality.
- P07/P08/P10/P11 remain pending. Their live scouting, audio listening, facecam, repair/alignment, translation and English-caption fallback functions are still listed as missing in the audit.

### Packaged audio-listening fixture, 2026-12-01

The stable app passed the complete Gemini-protocol audio branch against a loopback-only fixture: native excerpt extraction, re-transcription, one inline audio request, heard-caption persistence, passage proofreading and a rendered clip (23 words). Three fixture AI calls total. Evidence: `/private/tmp/cutsy-production-check/audio-fixture-report.json`.

This is not live verified against Gemini. The fixture refuses to overwrite an existing Gemini Keychain item, installs a public synthetic test token only when absent, and removes that exact token in `finally`. The user-provided Gemini key file was not read or copied. No calls were made to a paid API. Optional word-timing-model and real-service behavior remain pending.

### 2026-12-01 packaged speech and live Gemini evidence

- Quiet ASR chunks and token-to-word conversion now have Python differential
  fixtures, including a 2,102-second source. Arabic model downloads through Tools
  with the exact upstream SHA; its native transducer loads. No representative
  Arabic speech accuracy test has run.
- Live verified: Gemini `gemini-3.1-flash-lite`, 2026-12-01. The production
  packaged app transcribed the openly licensed repeated Parakeet sample, used forced fallback picking for
  one clip, listened to it, and rendered it. Initial six network attempts:
  503, 400, 200 (picking), 400, 200 (listening), 400. Budget then stopped further
  requests. No quota/billing error occurred.
- After fixing excessive serving-schema constraints, a checkpoint resume in the
  production packaged app made exactly two successful live calls: proofreading
  and Spanish caption translation, then rendered revision 2. The English audio
  passage about Phebe turning away from the old portrait became Spanish captions
  retaining that meaning. Listening words also agree with the local ASR passage;
  this is a short synthetic-fixture comparison, not a human listening audit or
  evidence of long-form picking quality.
- Reports: `/private/tmp/cutsy-production-check/live-gemini-initial-report.json`,
  `live-ai-initial-requests.json`, `live-gemini-report.json`,
  `live-ai-requests.json`. Two credential preflights (2.5 model 404, 3.1 model
  success) and two tiny schema diagnostics (200, 400) were additional generation
  attempts outside the packaged flow. Dedicated AI word timing remains missing;
  P05/P06/P07/P08/P10/P11 are not complete from this evidence. Other providers
  remain fixture-tested only.
- Temporary Gemini Keychain entry removed after both runs. Real key file left
  untouched; no key was copied into code, fixtures or the package. Test windows
  closed after verification.

### 2026-12-01 normal picking live follow-up

Live verified: Gemini `gemini-3.1-flash-lite`, normal `Video: finding clips` path,
not forced fallback. Fresh packaged job `e119c23f-f49e-494b-bf15-54d81da0cf52`
used 330.59 seconds of 48 distinct LibriSpeech utterances (CC-BY-4.0, OpenSLR12,
Hugging Face dummy validation subset), with a synthetic test-pattern video.
Exactly four HTTP 200 calls: normal picking, listening, proofreading, Spanish
translation. One rendered clip spans 196.37–218.67 seconds. Start matches the
196.38-second ground-truth utterance boundary. The humorous exchange about eating,
sleeping and not working remains understandable, but the end includes the start
of the next exchange. Heard captions omit "Kaliko" after "Not exactly, returned".
This is a real quality limitation, not proof of consistently good boundaries.
No further live calls are needed for this evidence; optional timing remains
unverified. The temporary Keychain item was removed and the packaged app closed.

Current reports: `/private/tmp/cutsy-production-check/live-gemini-report.json`,
`live-ai-requests.json`, `varied-source-metadata.json`. The earlier caption-only
resume is preserved as `live-gemini-caption-report.json` and
`live-ai-caption-requests.json`. Ground truth and audio came from
https://www.openslr.org/12 and
https://huggingface.co/datasets/hf-internal-testing/librispeech_asr_dummy .

Overlapping word intervals match frozen reference `_place` behavior: only start
order and minimum duration are normalized; anchored end/start overlap is kept.
A Python-generated overlap fixture now exercises that behavior in TS.

### Optional timing adapter, packaged fixture verification

`CUTSY_AI_TIMING_MODEL` selects the optional Gemini Interactions transcription
model. Empty by default, matching reference. Non-English listening can use these
timings, with local alignment fallback on errors. Native packaged loopback
fixture a9c84175-e031-4e15-b55c-ff4872f53ca8 exercised listening, one Interactions
request, proofreading and rendering: three generation requests plus one timing
request, 23 caption words. This is protocol verification, not live Gemini timing
or real-language accuracy. Report: /private/tmp/cutsy-production-check/audio-fixture-report.json.

Transcript borrowing/checkpoints now live in pipeline/transcript.ts; a regression
proves restart uses the committed chunk/offset, and the packaged real-ASR core
fixture still renders successfully (b9140754-cb65-4bab-973c-11ccf01c67ac, three
fixture generation calls). 72 backend tests/743 assertions pass.

### Selected source ranges

Typed rangeStart/rangeEnd options now constrain native speech/loudness analysis,
YouTube transcript coverage/borrowing, scout inputs and listening context. Scout
prompts receive relative times; persisted clip/caption/render times remain source
absolute. Empty/out-of-source portions fail clearly. Packaged local-file fixture
c1405759-70dc-4747-912c-57dd6e2c91bf selected 10–30 seconds and rendered one clip at
10.09–19.79 with three fixture AI calls. This does not complete progressive
multi-block processing or the remaining import UI controls.

### Import option controls and shared dialog regression

Composer and import dialog share working controls for spoken/caption language,
clip count/length steppers, per-video hook/description, captions and minute ranges.
Creator/campaign default resolution and attachment drafts remain unfinished.
The packaged loopback fixture b27ffb3e-e319-4fea-8ade-f723436ec5d1 verified that
listening cannot overwrite a manual heading and that a manual description keeps
its URL, mention and newline through rendering. No real service was involved.

Packaged WebKit checks pass with options expanded at 1000×680, 1320×880 and
1600×949 (OS-capped height). All four selects really open with nonzero bounds
inside the window; title/footer remain pinned after focus-driven scrolling.
Normal/focus foreground contrast, composited against declared theme backgrounds,
is at least 8.78 dark / 7.88 light for enabled measured controls. This is not a
native-backdrop or hover/pressed contrast guarantee. Native PNGs and report:
/private/tmp/cutsy-ui-review/cutsy-import-minimum.png,
cutsy-import-default.png, cutsy-import-large.png and shell-report.json.
76 backend tests/764 assertions and 10 UI tests pass; typecheck, format and stable
packaged build pass. The test app is closed afterward.

### Import visual correction evidence

The shared import controls now have single stepper icons, sized +/- buttons,
rounded/padded selects and focus rings, visible secondary/primary footer buttons,
and vertically stacked range pills with normal padding. Spoken language uses the
upstream segmented control. Labels remain 15 px, with 14 px secondary status text.
reference's empty cell beside Caption language and mostly empty Captions card are
confirmed in the reference and retained. The narrow native helper dialog stacks
ranges; its wide inline composer uses the same controls.

New native captures include both halves in both themes:
/private/tmp/cutsy-ui-review/cutsy-import-after-minimum-light-top.png,
cutsy-import-after-minimum-light-bottom.png (also default/large and dark).
Before captures: cutsy-import-before-minimum.png and cutsy-import-before-default.png.
Matching light-theme inline references (one synthetic source/clip, tour dismissed):
reference-options-light-top-1320x880.png, reference-options-light-bottom-1320x880.png,
cutsy-composer-options-light-top-1320x880.png,
cutsy-composer-options-light-bottom-1320x880.png (also 1000x680).
reference has only a light content theme; no fake dark reference was created.

Packaged checks now inspect painted descendant text and input value/placeholder
widths, reject a deliberately overflowing control, verify nonzero open-popup
bounds and pinned chrome, and exercise enabled primary foreground contrast in
both themes. Hidden radio/checkbox backing inputs are excluded because they do
not paint text. Current shell-report.json has zero overflow failures at all three
sizes. This supplements visual inspection, not a claim of pixel identity.
Legacy stylesheet: 1,215 -> 601 lines; 118 lines of shared dialog styling moved to
reference-dialogs.css, and unused shell/library selectors were deleted.

### Group 0: attachment drafts and durable job controls

| Feature                             | State               | Evidence / remaining gaps                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Attachment drafts and batch import  | Fixture-tested only | Native selections stay staged until confirmation; composer and dialog expose removable attachments, URL previews, validation, deduplication and five-video limits. Six backend fixtures and updated ui-sdk interaction tests pass. No real provider calls. Packaged UI bridge timed out, so visual parity is unverified. |
| Job cancellation, retry and restart | Fixture-tested only | Persist cancellation before abort; block retry/delete until worker acknowledgement; reconcile interrupted cancellation on restart; check cancellation before success. Store restart fixture passes. Full packaged process cancellation/restart regression remains needed.                                                |

### Group 1a current feature state

The P12 to P14 feature rows supersede earlier function-level renderer/template
"Missing" audit entries. Group 1b still owns the Styles/clip editor UI. Automatic
sample-camera detection and shot-aware podcast planning remain in 1c. Camera
mask edges and PNG resampling are visually checked, not pixel-differential tested.

- Live chat/automatic clips/watch: working through real worker/service with dev growing-HLS acceptance; transcript/chat/AI selection fixture-tested only. Twitch anonymous chat real-verified; native Kick/YouTube unverified. See docs/b3-progress.md for fidelity limits.

Fixture provenance: committed JSON fixtures were generated once from the frozen reference and are kept as data. The Python generation helpers have been removed; tests use the retained data directly.
