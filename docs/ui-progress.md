# UI progress

Target: frozen reference `web/index.html` (commit `9bfd8818`), local single-user mode, restyled in Glassrune (black and white, translucent, macOS vibrancy). Posting, OAuth and scheduling are out of scope and shown disabled.

Checks per slice: dev build via `bun scripts/ui-review.ts <scenario> <name>` (isolated `CUTSY_DATA`, network blocked), light and dark at translucency 50, then typecheck, tests, format and build.

## Gap list

| #   | Screen or flow                                                                                                                   | Reference                                        | Cutsy before                                     | Status  |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ | ------- |
| 0   | Foundation: Glassrune tokens, translucency setting, Tailwind migration, legacy CSS removal                                       | `:root` tokens                                   | 4,184 lines of legacy and reference CSS          | Pending |
| 1   | Shell: sidebar nav counts and working badge, streamer list with Live/Rec tags, AI card, More menu, bell popover, topbar, banners | `drawShell`, `openAcct`, `openBell`              | Partial, bell shows a notice, More opens palette | Pending |
| 2   | Home: hero composer, trending live, famous streamers, campaigns paying now, overview stats, chart and next steps                 | `go("overview")`, `drawOverview`, `drawHomeLive` | Hero and composer only                           | Pending |
| 3   | Composer and attachments: links, files, options, streamer, style, language, range, make clips                                    | `drawAdd`, `drawAtt`, `makeClips`                | Ported, legacy CSS                               | Pending |
| 4   | All videos: job cards, live jobs, clip grid, selection bar, batch delete and download                                            | `drawJobs`, `jobHtml`, `drawSelBar`              | Partial                                          | Pending |
| 5   | Clip dialog: player, trim, text, look, post text, remake, download, delete; post disabled                                        | `drawClipDlg`                                    | Separate editor page                             | Pending |
| 6   | Streamers: Find (search, trending live, all live, famous) and My streamers                                                       | `discoverPage`, `myStreamers`                    | Simple creator list                              | Pending |
| 7   | Streamer page: Clips (live player, campaign bar, composer, jobs), Setup, Campaign tabs                                           | `setTab`, `drawCreatorForm`, `drawCampaignTab`   | Missing                                          | Pending |
| 8   | Campaigns: Find and My campaigns, campaign page steps and videos                                                                 | `drawCampaigns`, `campPage`                      | Disabled nav item                                | Pending |
| 9   | Schedule                                                                                                                         | `drawSchedule`                                   | Disabled nav item                                | Pending |
| 10  | Styles: list, preview video, editor with live preview and box drag                                                               | `drawTplTab`, `drawTplEditor`                    | Ported, legacy CSS                               | Pending |
| 11  | AI page: provider and key form, models, usage charts                                                                             | `drawAiKey`, `drawUsage`                         | Inside Settings                                  | Pending |
| 12  | Settings: Connected apps (disabled), Speech models, Storage, Updates, App, Appearance                                            | `drawSettings`                                   | Single page                                      | Pending |
| 13  | What's new page, tour, confirm dialogs, toasts, new streamer dialog                                                              | `updatesPage`, `startTour`, `ask`, `askOpts`     | Partial                                          | Pending |

## Intentional differences

- Accounts, admin, email verification, feedback upload and the hosted sign-in pages do not exist in single-user local mode.
- Sora typography, monochrome Glassrune palette and native title bar.
- Posting, OAuth and scheduling are disabled with clear copy.

## Log
