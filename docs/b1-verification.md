# B1 verification

B1 backend paths are connected. UI implementation remains parked.

- Typecheck passed. 154 backend tests passed, 1217 assertions. 12 UI tests passed.
- Source build and stable macOS package passed. Existing missing-icon, bundle-size
  and hdiutil deprecation warnings remain; no build failure.
- Frozen Python fixtures cover quality ranges/overlaps, HLS parsing and rolling
  relay output, camera box/location/scoring, image-answer parsing, speaker crop
  math, cut detection, shot tracking, merged plans, filter graphs and caption places.
- Pixel fixtures compare OpenCV grayscale and Canny by SHA-256 and area/linear
  resize arrays exactly. External fixture runtime: OpenCV 4.12.0.88, NumPy 2.2.6.
- Native face detection on the public-domain NASA portrait found one face.
  Maximum x/y/w/h difference against reference OpenCV YuNet was 1.34 pixels.
  This is a tolerance fixture, not a broad detector accuracy benchmark.
- The two-speaker scene uses two positioned copies of the same public-domain
  portrait. The shot changes from split to full at frame 60, at 30 fps.
- Standalone render evidence: /private/tmp/cutsy-layout-analysis/report.json.
  The camera has no adjacent green strip after switching to actual Canny edges.
  Split frames show one face per half, then one source crop after the cut.
- Packaged run: /private/tmp/cutsy-ui-review/run-PRKvDI/report.json.
  Five backend actions succeeded: sample/camera render, sample/speaker render,
  and quality analysis. Static ranges were [[0,10]], rejected=true.
  The process report has no surviving owned processes.
- Inspected packaged PNGs in that directory:
  analysis-camera-1.png, analysis-camera-3.png,
  analysis-speakers-1.png, analysis-speakers-3.png.
  Preview renders are visibly soft because their source is the existing 640x360
  preview sample. Faces are discernible. Gray margins in the speaker crops are
  from the synthetic source background. The split has the expected black seam.
- Earlier failed checks: missing fonts in the standalone test workspace, an
  undersized speaker fixture that correctly selected fit mode, and a stationary
  game panel included beside the webcam. Test setup and image processing were
  corrected; these are not accepted outputs. No UI fidelity claim is made.
- Real Twitch, real AI image providers, diverse moving faces, A/V synchronization
  on real conversational footage and long-video throughput remain unverified.
  AI selection tests use a stubbed client; relay HTTP tests use mocked upstreams.

Reproduce after building with `bun scripts/build.ts` and
`hutch electrobun build --env=stable`:

1. `bun scripts/verify-layout-analysis.ts`
2. `CUTSY_LAYOUT_FIXTURES=1 bun scripts/packaged-check.ts scripts/packaged-layouts.json`

The package builder clears the project artifacts directory. Evidence therefore
lives in the isolated temporary directories above rather than under artifacts/.
See handoff.md for infrastructure helpers intentionally replaced, and
native/face/README.md for detector choice, differences and source provenance.

Naming audit: eight retained matches. NOTICE lines 7/8/9 and third-party notices
lines 5/7/12 identify the licensed upstream and its copyright/source. Third-party
notices line 101 identifies the immutable model source; tool manifest line 65 is
its immutable download URL. No namespaced saved keys were renamed or found.
