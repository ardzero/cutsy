# Backend B1

- Work only on pc. Main untouched. User's AGENTS.md remains uncommitted.
- UI is parked for Claude. Prior Styles work remains incomplete and unaccepted.
- B1 adds offline native face detection, camera selection, shot-aware split plans,
  render/caption hooks, opt-in static filtering, HLS ad relay and typed analysis RPC.
- Core commits: 270fdac quality, a5a55ff ads, c3c3194 native detector,
  d8cbe91 split, 6f6f25d camera borders, 010f87e analysis RPC,
  ee4fc14 exact OpenCV pixels, f060de7 AI camera, 86d357d sampling/cache,
  de5bacd packaged scenarios, 7cff376 quality action, db1bf50 relay HTTP test.
- Naming cleanup: a9a49e8 renamed 14 paths and updated references.
  No old-name settings/storage keys existed; no saved-key migration was needed.
  Only license/source attribution and immutable speech download URLs retain it.
- Detector: BSD-3-Clause libfacedetection, source/weights vendored under native/face.
  Manifest pins its binary SHA-256. Rebuild script rejects unexpected bytes.
  NASA public-domain portrait differs from reference boxes by at most 1.34px.
- OpenCV.js 4.12.0-release.1 runs offline. Exact grayscale/Canny/area/patch fixtures.
  Python fixture environment is external, OpenCV 4.12.0.88 and NumPy 2.2.6.
- Camera AI uses mocked tests only. No real accounts, paid calls, posting or push.
- Quality defaults off. Boolean skipStatic is exposed through saveSettings.
- Typed videoAnalysis RPC and analyzeVideo action resolve source by stored job ID.
- Relay uses ephemeral 127.0.0.1 port and random token, closed after each download.
  Upstream redirects fail closed. Real Twitch service behavior remains unverified.
- Standalone original helpers not retained, with reasons:
  facecam._cv2: replaced by pinned native detection and OpenCV.js.
  facecam._no_window: Windows subprocess flag is outside the macOS target.
  facecam._faces Haar fallback: native detector is used; absent tools use borders.
  split._finder: replaced by native detection, preserving thresholds and box shape.
  adskip.url: replaced by a per-download capability URL, never a fixed shared URL.
  adskip.prepare: explicit relay lifetime replaces command rewriting/fallback to ads.
  adskip.ensure: owned per-download server replaces shared-port discovery and ping.
  adskip._fetch: platform fetch with timeout replaces httpx; redirects disallowed.
  adskip._Handler.do_GET: Bun fetch handler, same first-ad wait and playlist response.
  adskip._Handler._send: Bun Response replaces HTTPServer writes.
  adskip._Handler.log_message: no request logging is installed.
- Other private helpers are combined into readFrames, camera-borders, camera-ai,
  vision and existing Media methods rather than retained as Python-shaped APIs.
- Verification scripts: generate-{quality,ad,split,face}-fixtures.py use REFERENCE_ROOT;
  verify-layout-analysis.ts renders local fixtures; packaged-layouts.json exercises
  packaged camera/split renders and static rejection with CUTSY_LAYOUT_FIXTURES=1.
- Verification: typecheck, 154 backend tests, 12 UI tests and stable package pass.
- Packaged camera/split renders and static rejection pass; no owned survivors.
- Frames are soft from the 640x360 sample; gray speaker margins match the fixture.
- Full results and resolved failures: docs/b1-verification.md.
- Next group is B2 jobs/media/transcribe. B3-B5 follow; posting remains deferred.
