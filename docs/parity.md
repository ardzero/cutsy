# reference local parity

Frozen source: `9bfd8818ed2399b580c5a0d499a5288d94afe7b9`. All rows in scope. Status is pending unless evidence says otherwise; implementation is not verification.

| ID | Feature | Reference source | Status | Verification |
|---|---|---|---|---|
| P01 | URL import, validation, metadata and previews | studio/media.py, safe.py | Pending | YouTube/Twitch/Kick fixtures, reject other/private network URLs |
| P02 | File import and multi-import queue | studio/server.py, jobs.py | Pending | Native picker, multiple local videos |
| P03 | Download retries, sections, thumbnails, subtitles | studio/media.py | Pending | Mock yt-dlp metadata/progress and section offsets |
| P04 | English/Arabic ASR and model lifecycle | studio/transcribe.py, fetch_model.py, asr_worker.py | Pending | Native WAV fixtures, timing/chunk offsets, unload/download/remove |
| P05 | AI providers, discovery, key tests and aliases | studio/ai.py | Pending | 17 providers through three protocols, discovery and refused-key fixtures |
| P06 | JSON parsing, retry/fallback, usage accounting | studio/ai.py, brain.py, usage.py | Pending | SSE/tool arguments, invalid schemas, Retry-After/daily limits |
| P07 | AI clip picking, windows, sentence snaps, dedup, force | studio/brain.py | Pending | Transcript fixtures, no-AI and no-speech cases |
| P08 | Hooks, titles, description, hashtags and game rules | studio/brain.py, games.py, hashtags.py | Pending | Bound text, strip links, campaign/game tags |
| P09 | Loudness/chat and independent live judges | studio/brain.py, live.py | Pending | Synthetic signal/transcript fixtures |
| P10 | Gemini listening, word timing and proofreading | studio/ai.py, brain.py | Pending | Audio/Interactions HTTP fixtures and failure fallback |
| P11 | Caption cleanup, translation and romanization | studio/brain.py, roman.py | Pending | All CAP_LANGS and KEEP_LANGS with script/time preservation |
| P12 | ASS captions, three presets, hooks and emoji | studio/render.py | Pending | Compare caption frames and timed highlight fixtures |
| P13 | Editable caption templates and live previews | studio/templates.py | Pending | Create/update/delete/default/sample source |
| P14 | Blur/crop/gameplay/facecam layouts | studio/render.py, facecam.py | Pending | Video geometry and cam/no-cam fixtures |
| P15 | Podcast split, face tracking and shot changes | studio/split.py, facecam.py | Pending | One/two speakers and cut transitions |
| P16 | Ad segment skipping and relay | studio/adskip.py | Pending | HLS ad discontinuity/range fixtures |
| P17 | Static-screen/motion quality filtering | studio/quality.py | Pending | Static and moving video fixtures |
| P18 | Durable jobs, progress, cancellation, retry/restart | studio/jobs.py, load.py | Pending | Kill worker, restart, cancelled subprocess, bounded concurrency |
| P19 | Clip edit, duplicate, trim, captions, restyle/render | studio/jobs.py, server.py | Pending | Edit metadata/words/times and verify new output |
| P20 | Library, download/open, search, source retention | studio/jobs.py, server.py | Pending | Known files, failed renders, keep posted assets |
| P21 | Creators, channels, language, game and settings | studio/creators.py, profiles.py | Pending | CRUD, normalized channel links, activity log |
| P22 | Live detection, auto recording and watch rules | studio/live.py, profiles.py | Pending | Online/offline and retry fixtures |
| P23 | Rolling buffer and recording | studio/live.py, capture.py | Pending | Segment finalization, retention and low disk |
| P24 | Live chat signals Twitch/Kick/YouTube | studio/live.py | Pending | Recorded protocol transcripts and reconnect |
| P25 | Manual mid-stream clip and AI live clipping | studio/live.py, brain.py | Pending | Clip across segments and buffer boundary |
| P26 | Live crash recovery and resume | studio/live.py, recorder.py | Pending | Orphan process/partial segment/restart cases |
| P27 | Discover live, games, famous and search | studio/discover.py, profiles.py | Pending | Recorded GraphQL/public responses and cache errors |
| P28 | Public Content Rewards list/details | studio/campaigns.py | Pending | Next payload parsing, stale cache and changed site |
| P29 | Campaign library, briefs, rules and logos | studio/creators.py, campaigns.py | Pending | CRUD, parse brief, logo and creator assignment |
| P30 | Campaign auto-post rules and clip extras | studio/creators.py, posting.py | Pending | Rule precedence, caps and hashtags |
| P31 | YouTube OAuth, token refresh and account removal | studio/accounts.py | Pending | State replay, refresh errors, private-only warning |
| P32 | Instagram/Facebook login and token lifecycle | studio/accounts.py | Pending | OAuth fixtures, professional account selection, HTTPS route |
| P33 | TikTok OAuth/PKCE and creator capabilities | studio/accounts.py | Pending | Scope/privacy/audit gates and refresh fixtures |
| P34 | Public expiring Instagram clip delivery | studio/accounts.py, server.py | Pending | Expiry, Range, unknown route and no local RPC leakage |
| P35 | YouTube resumable upload and processing | studio/accounts.py, posting.py | Pending | Chunk/retry/status fixture, quota wait |
| P36 | Instagram container/upload/publish/status | studio/accounts.py | Pending | Public fetch URL and processing fixture |
| P37 | TikTok chunk upload/status and privacy | studio/accounts.py | Pending | Chunk math, creator caps, consent/capability gate |
| P38 | Posting queue, schedule, spacing and daily caps | studio/posting.py | Pending | Timezone/day boundary, reschedule/cancel/retry/overdue |
| P39 | Creator/campaign automatic posting | studio/posting.py, creators.py | Pending | On-ready enqueue and no duplicate jobs |
| P40 | Post views, processing/deleted checks and history | studio/posting.py, accounts.py | Pending | Fixture polling and provider unavailable state |
| P41 | Provider configuration and usage views | studio/ai.py, usage.py | Pending | Keys never roundtrip, day/purpose/creator totals |
| P42 | Storage info/move/cleanup and disk pressure | studio/storage.py, jobs.py | Pending | Restart migration, retained assets, failure rollback |
| P43 | In-app notifications and native notifications | studio/notices.py, alerts.py | Pending | Read/unread/persist and opt-in native permission |
| P44 | Discord/Telegram alerts, digest and awake state | studio/alerts.py | Pending | Mock transports only, no real messages |
| P45 | Update detection, idle install and rollback | studio/updates.py | Pending | Local update fixture, integrity and failed launch rollback |
| P46 | First run, themes, keyboard and error/empty/loading states | studio/web/ app workflows | Pending | ui-sdk agent/keyboard tests and packaged UI |
| P47 | About, licenses, source and third-party supply chain | studio/LICENSE, fonts/, emoji/, models/ | Pending | Bundle inspection and artifact manifest |

Excluded: multi-user/auth/admin, email/feedback/support/marketing, Docker/Postgres, remote ASR and server recorder deployment. Native Windows/Linux builds and signing/notarization need external environments/credentials; platform adapters remain isolated. Real OAuth/posting/alerts/updates are fixture-tested until user configuration at handoff.

## Screen parity against frozen web/index.html

Native title-bar clearance, Sora and minimum readable text sizes intentionally differ. Monochrome Glassrune tokens replace reference's palette. Screens remain partial until their interactions and all states match.

| Screen | Status | Remaining | Verification |
| --- | --- | --- | --- |
| Shell/sidebar | In progress | Discover suggestions, More menu, connect-apps dialog | Unit collapse/shortcuts; first packaged screenshots in /private/tmp/cutsy-ui-review |
| All videos | In progress | Full options, clip actions, selection and filters | Real fixture source/clip thumbnails and inline imports; packaged dialog bounds |
| Home | In progress | Live feeds, campaigns and activity tiles | Hero/composer ported, packaged capture |
| Streamers | Pending | Upstream layout, discover and details | Existing creator form tests only |
| Campaigns | Pending | Full port and data integration | Not verified |
| Schedule | Pending | Full port and queue integration | Not verified |
| Styles | Pending | Full port and renderer parity | Not verified |
| Clip editor | Pending | Upstream layout and full editing behavior | Existing implementation retained |
| Settings/AI/storage/About | Pending | Upstream layout and remaining backend features | Existing key secrecy test only |
| First run/updates/notifications | Pending | Full port and native checks | Not verified |

## Packaged evidence, 2026-12-01

The full parity scope remains unfinished. This evidence verifies the core slice only, with a local fixture AI transport, not a real provider.

- Latest stable macOS package imported the synthetic speech file, ran the pinned sherpa model, produced 23 word timestamps, selected one clip through two fixture AI calls and rendered a playable MP4. Evidence: `/private/tmp/cutsy-production-check/core-report.json`.
- The packaged editor opened the result with video readyState 4. Changing Post title and pressing Save and render produced revision 2 with renderedRevision 2 and a new output file. Evidence: `/private/tmp/cutsy-ui-review/core-edit-report.json`.
- Shared dialog measurements assert horizontal center and window containment for content, title and footer at minimum/default/large window sizes. The OS caps the requested large height to the available display.
- Contrast probe composites computed ancestor backgrounds against the declared theme base, checks normal/focus text, icons and input colors, and reports disabled controls separately. Native backdrop, hover/pressed and arbitrary video pixel contrast remain unverified.
- Glass/vibrancy remains unverified. Source-default tokens and native code match Glassrune; the user should judge the native result by eye. No reference theme preferences were changed.
