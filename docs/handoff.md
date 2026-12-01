# Current state: 1b-i Styles remains incomplete, not accepted

- Stay on pc. AGENTS.md is the user's uncommitted edit. Main untouched.
- New commits: de13140 preview tools/failure reporting; 3153d65 browser preview
  foundation and geometry oracle; af8b6ce preset tiles; 2b3b5e6 drafts,
  confirmations and text dragging; 9b16093 camera dragging/resizing.
- Diagnosed original packaged failure: run-xC9sfA/data/tools is empty.
  packaged-check installed ffmpeg only for JSON scenarios, not JS scenarios.
  All scenarios now install verified ffmpeg. StyleSample checks availability
  before its fallback and retains subprocess failures in its error message.
- Preview missing-tools UI provides an Install preview tools action.
- StylePreview now uses one sample, browser video/caption/heading/camera layers,
  bundled caption fonts, shared animation clock, visibility observer, source
  crops, pop/fill/box animation. No backend card renders or Preview changes.
- Gallery grid begins matching 148px minimum reference cards, with clickable previews.
- Exact frozen CAP_PRESETS, HOOK_PRESETS and LAYOUT_PRESETS values are ported.
- Draft edits persist locally and recover on remount. Delete and leave confirm.
- Captions/heading drag to reference snap lines; camera moves/resizes with
  reference edge snapping. Source crop drag UI is still missing.
- Verification: 141 backend tests and 12 UI tests passed before final camera
  changes. Latest typecheck passes. Geometry oracle has 252 assertions against
  actual frozen JS campGeo/tplGeo/tplDest/tplFit, vendored under tests/fixtures.
- Caption differential oracle is NOT implemented. Exact tplCap output remains
  unverified. Picker/chip/hover, creator selection, route recovery and exact
  editor control layout remain incomplete. Current preset tiles are preliminary.
- CSS cleanup has NOT been done. legacy.css currently has 545 lines.
- Packaged run-EInWMF reported 11 videos, first readyState 4, no alerts and no
  surviving processes. PNG showed blurred fill, not discernible video: FAILED
  visual check. Poster fallback was added afterward, not visually verified yet.
- Latest source build passes. The last stable package predates camera handlers.
- Required 8 gallery/editor size/theme PNGs and reference comparison NOT done.
- Do not advance to 1b-ii or claim Styles parity from these checks.
