# Current state: group 1a backend

- Work stays on `pc`; main untouched. User's AGENTS.md edit stays uncommitted.
- Read frozen templates.py (442 lines) and render.py (796 lines) fully before porting.
- Full canonical Look model: captions, heading, destination/source camera boxes,
  game crop, cam radius/border, nine layouts and ten immutable presets.
- Legacy saved template entities migrate to normalized Look snapshots, preserving
  their explicit font size, colors, placement and caption/heading switches.
- CRUD, duplicate, default, creator/default selection, legacy reuse, 30-style limit.
- Existing action RPC has validated inputs; dedicated templateCatalog and
  templateMutation RPC also give typed catalog and mutation responses.
- Import resolves a template snapshot; later template edits/deletion leave clips alone.
- Renderer now measures fonts, balances rounded headings, groups/times/positions
  captions, implements pop/box/fill/plain, emphasis, caption boxes, script/fallback
  lines, notes, logos, PNG emoji, game crops, all base layouts and supplied cameras.
- Camera stacking, rounded masks/borders, source boxes, quality-height calculation.
- Reference preview sample generation, video selection/list, thumbnails, persistent
  sample, blurred still and rendered previews; capability URLs serve style media.
- Portrait sources follow source geometry. Podcast without a shot plan uses blur.
- Font metrics record the external Pillow BASIC reference at 200px. Fontkit reads
  TTF geometry and shapes characters outside that measured set; these are not
  claims of pixel equality with a different Pillow/RAQM installation.
- Cam/emoji raster operations use TS plus ffmpeg Lanczos instead of Pillow.
  Mask edges have visual coverage, not pixel-differential coverage.
- macOS VideoToolbox with x264 fallback replaces source Intel QSV probing.
- Template storage is SQLite instead of per-account JSON/memory locks.
- Still intentionally unported branches: templates.sample_cam automatic detection;
  render.render_clip split.plan/graph/cap_places shot planning. Both belong to 1c.
- No entirely omitted source functions beyond that detection entry; file/context
  accessors map to Store and source helper closures map to TS implementations.
- Emoji system-font fallback for Linux/Windows is not ported: macOS uses the
  original bundled MIT Fluent PNG set. Missing PNGs are omitted as in the source.
- Verification: 140 backend tests, 12 UI tests, typecheck and stable build.
- One Python-generated fixture set covers normalization, all presets' ASS, script
  captions, fallback text, all layout filters, supplied cam plans and needed height.
- Packaged render checks exercise 20 cases: ten presets, nine layouts, rounded cam.
- Build includes unicode-properties/data.trie in app and worker: fontkit needs it.
- Renderer checks use the reference's gradient fallback, no real services/accounts.
- Next: 1b only, Styles and clip editor 1:1 from frozen web/index.html with Tailwind.
- Do not count the existing generic Styles list as completed UI parity.
- 1c follows: detection, shot-aware split, quality filtering, ad skip.
- Posting stays deferred. No pushes, releases, paid calls or real accounts used.
- Implementation commit: e4d71ec. Final typecheck rerun passed after commit.
- Final packaged evidence: /private/tmp/cutsy-ui-review/run-q2plC5/report.json;
  20 successful backend render actions, no surviving marked processes.
- Frame PNGs and manifest: /private/tmp/cutsy-ui-review/run-q2plC5/data/style-previews/
  contact-sheet.png and frames.json list all 20 individual PNG paths.
