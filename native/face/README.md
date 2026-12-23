Offline face detector

Vendored from ShiqiYu/libfacedetection commit acf7b254121927e7dced30e233a2e03119f28ea2.
BSD-3-Clause terms are retained in vendor/LICENSE and each original source file.
Weights are embedded in facedetectcnn-data.cpp. No network or Python at runtime.
Apple Silicon NEON build: scripts/build-face-detector.ts. The executable is pinned
by SHA-256 in assets/tool-manifest.json and installed through the existing Tools path.

Chosen because it uses the YuNet family, runs without OpenCV or an inference runtime,
and has permissive source and weights. Confidence is quantized to integer percent;
coordinates are integer pixels. On the bundled NASA portrait, maximum coordinate
difference from the reference OpenCV YuNet output is 1.34 pixels. One portrait is
not a recall/precision study. Thresholds are 75 for webcam and 70 for split analysis.
Image processing uses the pinned OpenCV.js 4.12 runtime. Grayscale conversion,
Canny 60/160, area resize and linear patch resize match Python OpenCV 4.12
through deterministic fixtures, including SHA-256 comparisons for pixel outputs.
The external fixture environment uses opencv-python-headless 4.12.0.88 and
numpy 2.2.6; neither is shipped. OpenCV.js uses embedded WebAssembly offline.
