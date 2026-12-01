# Current state: group 1b partial, not accepted

- Work stays on pc. User's AGENTS.md edit remains uncommitted; main untouched.
- 1a backend remains intact. Do not advance to 1c yet.
- Commits: dcf4754 effects, e97d3dd synthetic sample, a7f4624 Styles,
  778827a clip canonical Look and word timing.
- Styles now reads the typed catalog: built-ins, saved styles, create/edit/copy,
  duplicate/delete/default and preview source selection use 1a operations.
- LookControls exposes every canonical caption/heading/layout/camera field.
- Preview videos use backend rendering, serialized in the view. They are NOT
  the required immediate browser-side live previews. Queued unmounted previews skip.
- Clip editor exposes canonical Look, word text/start/end, busy/dirty/save/discard.
- Posting remains disabled. No providers, accounts, pushes or paid calls used.
- Three remaining useEffect calls replaced by subscriptions: now zero in mainview.
- CSS is still 4,184 lines. Required CSS reduction is NOT complete.
- Synthetic fallback now uses moving testsrc2 plus off-center camera-like shapes.
  Marker synthetic-v2 invalidates the old gradient sample. Not real footage.
- Verification: typecheck, 140 backend tests, 12 UI tests passed.
- Stable packaged build passed; last small preview lifecycle/default selection
  edits followed that build and have typecheck coverage only.
- Packaged Styles navigation smoke: /private/tmp/cutsy-ui-review/run-xC9sfA.
- Required 12-screen size/theme PNG comparison has NOT been performed.
- Frozen source read: Styles 5340-5635, editor 6010-6160, assorted action searches.
  This is not the required complete function-by-function source read or port.
- Still missing source behaviors: tplCap/tplAnim/tplPrev live browser geometry,
  tplWatch/tplLoop shared clock and visibility; tplChip/hover/picker;
  CAP_PRESETS/HOOK_PRESETS/LAYOUT_PRESETS tiles; tplDraft/Route recovery;
  tplPaint incremental preview; tplCtl exact control layout; source/cam/heading
  drag/resize/snap handlers; creator style selection; deletion/leave confirmations.
- Editor still lacks drawClipDlg exact layout, cdPrev/live overlays, cdPaint,
  cdView, vpWire custom player, trim scrubbing, duplicate, restyle picker and
  post-text autosave behavior. Posting calendar/actions remain intentionally deferred.
- Next: finish 1b source ranges and missing functions; replace temporary rendered
  preview gallery, migrate CSS, add Motion where reference animates, validate
  packaged gallery/style editor/clip editor at 1000x680 and 1320x880, both themes.
- Do not claim 1b parity from passing tests or the packaged navigation smoke.
