# Third-party notices

Cutsy is GPL-3.0-only. The dependencies and assets below retain their own licenses. Artifact-specific licenses and corresponding-source manifests accompany downloadable tools; a tool is not approved for distribution merely because it appears here.

## reference

Source: the reference app
Reference: 9bfd8818ed2399b580c5a0d499a5288d94afe7b9

MIT License

Copyright (c) 2026 reference contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Glassrune and Writer Computer

Glassrune: Copyright (C) 2026 ardzero. GPL v3. https://github.com/ardzero/glassrune

Writer Computer: created by joelbqz, GPL v3. https://github.com/joelbqz/writer-computer

See NOTICE for modifications and LICENSE for GPL text. Individual copied source notices are retained.

## Runtime dependencies

React and React DOM: Copyright Meta Platforms, Inc. and affiliates, MIT. https://github.com/facebook/react

ui-sdk: license and copyright distributed in node_modules/@ui-sdk/core and node_modules/@ui-sdk/react. Exact package license files must be included in packaged notices before release.

Zod: Copyright Colin McDonnell, MIT. https://github.com/colinhacks/zod

Bun: MIT, with separately licensed JavaScriptCore and other embedded dependencies. https://github.com/oven-sh/bun

Electrobun: MIT, with platform-native WebKit on macOS. https://github.com/blackboardsh/electrobun

## Downloadable native tools and models

sherpa-onnx: Apache-2.0. https://github.com/k2-fsa/sherpa-onnx

ONNX Runtime: MIT. https://github.com/microsoft/onnxruntime

Parakeet TDT v2 and FastConformer Arabic: NVIDIA, CC-BY-4.0. Retain original model cards, credit and artifact-specific provenance.

Deno: MIT and embedded third-party dependency licenses. https://github.com/denoland/deno

yt-dlp source: Unlicense. Standalone executables include separately licensed dependencies. https://github.com/yt-dlp/yt-dlp/blob/master/THIRD_PARTY_LICENSES.txt

ffmpeg build: GPL v3 compatible configuration only, with libass, libx264 and platform hardware encoders. Never enable nonfree. Final artifact requires exact corresponding source, build configuration and dependency notices; host Homebrew feasibility checks are not a redistribution artifact.

## Hugeicons

Free icons and React renderer: https://github.com/hugeicons/hugeicons-react

MIT License

Copyright (c) 2025 Hugeicons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## NVIDIA Arabic FastConformer speech model

NVIDIA `stt_ar_fastconformer_hybrid_large_pc_v1.0`, licensed CC-BY-4.0:
https://huggingface.co/nvidia/stt_ar_fastconformer_hybrid_large_pc_v1.0
License: https://creativecommons.org/licenses/by/4.0/legalcode

reference contributors exported the transducer branch to ONNX and quantized weights
 to int8 without retraining. Cutsy downloads that unchanged conversion at pinned
revision `3ae1fba562d68ce5299ea32659e5973cf464e034`:
https://huggingface.co/darkid/cutsy-arabic-speech/tree/8b378f0a391941ea4caa72009ccd87896cf66766
Cutsy changes only the installer integration and native invocation (2026-12-01).
The original model and converted weights remain under CC-BY-4.0.


## Phosphor icon paths

Selected SVG paths in assets/reference-icons.json are adapted through reference from Phosphor Icons.
Source: https://github.com/phosphor-icons/core
License: https://github.com/phosphor-icons/core/blob/main/LICENSE
Changes: selected paths wrapped for React and styled with Cutsy theme tokens (2026-12-01).

MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## fontkit

Fontkit 3.0.0 and its runtime dependencies are used to read bundled font metrics
and shape characters outside the recorded reference metric set. Fontkit is MIT
licensed, copyright Devon Govett. The package and dependency license texts are
included in `assets/licenses/fontkit-dependencies.txt`.

## Microsoft Fluent Emoji 3D

The heading emoji PNGs ported from the frozen reference reference are Microsoft
Fluent Emoji 3D, MIT licensed, copyright Microsoft Corporation. The original
license and attribution are retained in `assets/emoji/LICENSE` and README.txt.
