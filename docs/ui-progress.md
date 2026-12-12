# UI progress

Target: frozen reference `web/index.html` (commit `9bfd8818`), local single-user mode, restyled in Glassrune (black and white, translucent, macOS vibrancy). Posting, OAuth and scheduling are out of scope and shown disabled.

Checks per slice: dev build via `bun scripts/ui-review.ts <scenario> <name>` (isolated `CUTSY_DATA`, network blocked), light and dark at translucency 50, then typecheck, tests, format and build.

## Release status

All three reviewers approved the local single-user UI at `dc3e9f9`. Stable packaging and isolated runtime acceptance passed. See the acceptance record below.

## Gap list

| #   | Screen or flow                                                                                                                   | Reference                                        | Cutsy before                                     | Status                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ | ------------------------ |
| 0   | Foundation: Glassrune tokens, translucency setting, Tailwind migration, legacy CSS removal                                       | `:root` tokens                                   | 4,184 lines of legacy and reference CSS          | Done (slice 9)           |
| 1   | Shell: sidebar nav counts and working badge, streamer list with Live/Rec tags, AI card, More menu, bell popover, topbar, banners | `drawShell`, `openAcct`, `openBell`              | Partial, bell shows a notice, More opens palette | Done (slice 1)           |
| 2   | Home: hero composer, trending live, famous streamers, campaigns paying now, overview stats, chart and next steps                 | `go("overview")`, `drawOverview`, `drawHomeLive` | Hero and composer only                           | Done (slice 2)           |
| 3   | Composer and attachments: links, files, options, streamer, style, language, range, make clips                                    | `drawAdd`, `drawAtt`, `makeClips`                | Ported, legacy CSS                               | Done (slice 2)           |
| 4   | All videos: job cards, live jobs, clip grid, selection bar, batch delete and download                                            | `drawJobs`, `jobHtml`, `drawSelBar`              | Partial                                          | Done (slice 2)           |
| 5   | Clip dialog: player, trim, text, look, post text, remake, download, delete; post disabled                                        | `drawClipDlg`                                    | Separate editor page                             | Done (slice 3)           |
| 6   | Streamers: Find (search, trending live, all live, famous) and My streamers                                                       | `discoverPage`, `myStreamers`                    | Simple creator list                              | Done (slice 4)           |
| 7   | Streamer page: Clips (live player, campaign bar, composer, jobs), Setup, Campaign tabs                                           | `setTab`, `drawCreatorForm`, `drawCampaignTab`   | Missing                                          | Done (slice 5)           |
| 8   | Campaigns: Find and My campaigns, campaign page steps and videos                                                                 | `drawCampaigns`, `campPage`                      | Disabled nav item                                | Done (slice 6)           |
| 9   | Schedule                                                                                                                         | `drawSchedule`                                   | Disabled nav item                                | Done (slice 1, disabled) |
| 10  | Styles: list, preview video, editor with live preview and box drag                                                               | `drawTplTab`, `drawTplEditor`                    | Ported, legacy CSS                               | Done (slice 7)           |
| 11  | AI page: provider and key form, models, usage charts                                                                             | `drawAiKey`, `drawUsage`                         | Inside Settings                                  | Done (slice 8)           |
| 12  | Settings: Connected apps (disabled), Speech models, Storage, Updates, App, Appearance                                            | `drawSettings`                                   | Single page                                      | Done (slice 9)           |
| 13  | What's new page, tour, confirm dialogs, toasts, new streamer dialog                                                              | `updatesPage`, `startTour`, `ask`, `askOpts`     | Partial                                          | Done (slice 10)          |

## Intentional differences

- Accounts, admin, email verification, feedback upload and the hosted sign-in pages do not exist in single-user local mode.
- Sora typography, monochrome Glassrune palette and native title bar.
- Posting, OAuth and scheduling are disabled with clear copy.
- Home overview is computed from the local snapshot (no overview endpoint): tiles show recording, clips today, videos in progress and total clips instead of posting counts; the chart is one series (clips made).
- Live streams on Home and Streamers are not embedded; the stage shows the thumbnail and links out to the platform.
- Clip dialog keeps Cutsy's big text and trim controls next to the reference's style remake, so an existing capability is not lost.
- Streamer page live panel links out to the platform instead of embedding the player. The streamer cam box is found automatically or cleared; dragging it by hand is not offered.
- Live job card has no loudness sparkline (the backend does not expose it).
- Styles editor opens by route (styles/<id>, styles/new, styles/copy-<id>); unsaved changes are kept per window in local storage, not per browser tab.

## Log

- Slice 1: shell (sidebar, topbar, banners, bell, More menu, command palette, toasts) and disabled Schedule.
- Slice 2: composer rebuilt in Tailwind (fixes campaign picker reading the library), Home (hero, trending live, famous streamers, campaigns paying now, overview with chart, next steps, streamers table), All videos (job cards, live card, clip tiles, selection bar). Review harness gained a pre-launch seed hook.
- Slice 3: clip dialog over any page (player with seek, sound and full screen; autosaving title, caption and hashtags; Write again with AI; style, big text and trim with Make again; download, copy and delete; posting disabled).
- Slice 4: Streamers Find (search, gaming or everything, language, trending stage, all live, famous with groups, peek and follow dialogs) and My streamers table; New streamer dialog with channel preview. Verification bridge no longer waits on animation frames alone.
- Slice 5: streamer page. Clips tab (live panel with record and stop, campaign bar with style, caption language and clip settings, composer, jobs), Setup tab (channels, auto-record, AI decision settings, streamer cam, clip defaults, posting disabled, delete with keep-videos choice, unsaved-changes bar), Campaign tab (campaign in use).
- Slice 6: campaigns. Find campaigns (flow steps, search, sort, offline note), My campaigns table with usage, add by hand, campaign page (details dialog, clip preview, brief, logo upload and position, hashtags, small text, clip settings, auto-post disabled, turn it on, remove) and the campaign Videos tab. Job snapshots now carry the campaign key.
- Slice 7: styles. List with Yours and Ready-made, default badge, copy, edit, make default, delete; Preview video dialog with thumbnails; editor with live preview (drag captions, heading and cam box), Captions, Heading and Layout tabs with presets, animation, fonts, colours, sizes, cam look and drawn source boxes; unsaved changes kept for a week. Legacy Styles, StylePreview, LookControls and ClipEditor removed.
- Slice 8: AI provider setup, model discovery before saving, fallback order, connection test, key removal, daily usage, breakdowns and recent activity.
- Slice 9: Settings navigation, connected apps (disabled), speech model installation and removal, workspace storage and tool repair, native update status, App and Appearance. Removed legacy stylesheets. Verified solid background opacity in both themes.
- Slice 10: What's new and the nine-step tour. Migrated UI tests to the current composer, streamer form, clip tiles and library. Removed unused legacy components and fixed keyboard selection and numeric entry.

## Production review

Round 1 at `d911c7c` was blocked. Opus scored 6.5/10. Both Sol reviewers scored 6/10.

- Coalesced slow requests, limited workspace refreshes to SQLite changes and cached camera frames by source. Corrected trim tenths and guarded source and duration limits.
- Scoped batch actions to visible videos and clips. Streamer imports inherit current campaign and language settings. Other imports only override inherited fields when edited.
- Kept the current clip look unless another style is chosen. Restored word and timestamp editing and preserved corrections during render.
- Retried thumbnails as imports advance. Added file drops to the composer. WebKit transfers dropped files in chunks to local storage. The native picker still references originals.
- Rechecked named dialogs, menus and style tabs in both themes at translucency 50. Used measured clip durations for the new captures. The dev harness simulated a two-chunk file drop and removal. A separate test verifies queued bytes.

Review evidence lives in `/private/tmp/cutsy-ui-review/council`. The harness uses isolated data, cached video, local AI responses and blocked external networking. Live discovery results and real provider calls are outside this check. Posting, sign-in and scheduling remain disabled.

Round 2 at `39c6b3a` found missing captions on trim extensions after transcript edits. Sol A also found that explicitly choosing No campaign could still apply branding, the style chip could show the wrong default and the style preview source list could stay stale.

- Kept corrected words and timing over their original interval. Newly included speech goes through caption preparation. A pipeline test covers extending both edges, shortening and restoring the clip.
- Verified two consecutive renders with cached footage, a seeded transcript and mocked AI. After the first render the transcript contained the corrected word. After extending the end by half a second it retained the correction and added the next spoken word. The initial test FFmpeg lacked the ASS filter. The installed full build rendered both revisions successfully.
- The composer shows the inherited style and campaign. Explicit No campaign clears branding and rules. The preview picker refreshes with workspace changes. Duplicate drops now give feedback and offline labels have stronger contrast.
- Typecheck, 344 backend tests, 17 UI tests, formatting and the frontend build passed. Stable acceptance was reserved for unanimous approval.

Round 3 at `c7d7d0b` received Opus approval. Both Sol reviewers found that editing after shortening a clip could discard earlier corrections, and Sol B found that a partial range override was validated against global defaults. Sol A also flagged stale live discovery.

- Transcript edits now merge overlapping intervals and retain separate intervals. Four consecutive dev renders confirmed that two corrections and newly included speech survived shortening and extending the clip.
- Validate individual import fields before merging, then validate the complete range. With a campaign maximum of 120 seconds, changing only the minimum to 90 seconds queued a real local file with the displayed 90 to 120 second range.
- Discovery now refreshes on a two-minute cycle matching the provider cache and has a Refresh button. A busy composer reports a second drop instead of silently ignoring it.
- Both themes were checked at translucency 50. Typecheck, formatting, 345 backend tests, 17 UI tests and the frontend build passed.

Round 4 at `57affd0` received Opus approval. Sol A identified a text autosave race on immediate reopen. Sol B found that a word crossing a shortened trim could lose its original end time and that closing the editor lost unapplied changes.

- The dialog serializes text saves, sends changed fields only and waits for pending changes before closing. It restores saved heading, style, trim and word drafts. Invalid timing requires confirmation before discard.
- The editor preserves original word end times. Only rendering clamps them to the clip. A dev check closed immediately after editing, reopened, changed only the caption and reopened again. Four renders including a trim to 4.5 seconds and a second correction retained the original 4.9 second word end.
- Failed clips have a direct Try again action. Expired discovery lists now await the refreshed result, with a mocked test for first-refresh behavior.
- Verified retry through a successful local render and checked both themes at translucency 50. Typecheck, 345 backend tests, 18 UI tests, formatting and the frontend build passed.

Round 5 at `a3013ed` received Opus approval. Sol A identified a missing save when Quit or an update bypassed dialog close. Sol B found that audio analysis could overwrite saved text.

- Draft changes now autosave while the clip is open. Native Quit and update installation request a final editor save. An unsuccessful save defers installation. Home and Streamers menu actions use the current command IDs.
- Worker checkpoints merge current editor fields under a SQLite write lock. An integration test writes title, caption, hashtags and a draft on a second connection during mocked listening and checks the rendered clip.
- The isolated dev app saved the open draft, accepted a last heading change and exited via a native termination request. SQLite retained the final change. Update tests use a fake installer and cover successful and failed saves.
- Typecheck, 347 backend tests, 18 UI tests, formatting and frontend build passed. No live provider, stream, posting or update installation was used.

Round 6 at `bdb8f26` received Opus and Sol B approval. Sol A found a remaining stale write in source retrieval and shrinking.

- Source downloads, retention and shrinking re-read the current clip under a write lock and apply source changes only to the expected revision. A two-connection test pauses a mocked section download, saves through the editor, resumes retrieval and verifies the saved fields. It also covers edits during shrinking, changed revisions and deleted clips.
- Render and duplicate requests now take the write lock before reading. Quit offers Keep editing or Quit anyway if the final save fails or takes longer than five seconds. The default is Keep editing.
- The normal native Quit path preserved a last-second edit and exited. Both themes were checked at translucency 50. Typecheck, 348 backend tests, 18 UI tests, formatting and frontend build passed.

Round 7 at `0ed671a` received Opus and Sol B approval. Sol A found that another edit could arrive while native Quit waited for the final save.

- Quit and update installation now pause input before draining the save queue. Each holds its own pause until shutdown or restart. Cancelling Quit or deferring an update restores editing when no other exit is pending. Both final saves have a five-second deadline.
- A delayed-save UI test attempts a second edit while the request is outstanding, checks that the editor stays frozen after success and verifies editing after cancellation. The installer test verifies recovery after a failed save.
- The isolated dev app exited cleanly with the final heading in SQLite. Both themes were checked at translucency 50. Typecheck, 348 backend tests, 19 UI tests, formatting and frontend build passed.

## Round 8 and Stable acceptance

All three reviewers approved `dc3e9f9` with zero release blockers. Opus scored 8.5/10, Sol A scored 8/10 and Sol B scored 8.5/10. They sampled the 88 dev screenshots across both themes. This was a read-only review, without a full pixel comparison. The final checks passed with 348 backend tests, 19 UI tests, typecheck, formatting and the frontend build.

- Built Stable once for Apple Silicon. The DMG passed `hdiutil verify` and the uncompressed update archive matched the generated SHA-256. Packaging warned that the macOS icon source was missing. No release base URL was configured.
- Launched the self-extractor once with an isolated data path and a loopback-only sandbox. It reported successful installation. The relaunched app opened the default workspace database instead of the isolated one and never reported ready to the harness. The app and worker were stopped before the scenario ran. Startup can write to that database. The default workspace was left in place. The relaunched process's network isolation was not verified.
- The initial check ended before transcript renders or screenshots. The installer log and failed check report are in `/private/tmp/cutsy-ui-review/stable`. Temporary review workspaces were removed.
- Live services, real AI, update installation, signing and distribution are outside this acceptance evidence.

### Stable runtime follow-up

The requested follow-up passed on the extracted Stable 0.1.0 bundle (`15g3pnjhlghe5`) without rebuilding or rerunning the installer. The sandbox denied access to the default workspace and storage preference and allowed only loopback networking. Both the app readiness report and the open SQLite file confirmed the temporary workspace before UI automation started.

- Four successful renders covered correcting a word, shortening the clip, correcting a second word and restoring the start while extending the end. Both corrections survived and the newly included word appeared.
- The clip editor and offline Streamers refresh were checked in dark and light at translucency 50. AI was mocked. No live integration was tested.
- The app and worker exited and the temporary workspace was removed. The report and four screenshots are in `/private/tmp/cutsy-ui-review/stable-runtime`.
