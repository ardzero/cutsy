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

The reference contributors exported the transducer branch to ONNX and quantized weights
 to int8 without retraining. Cutsy downloads that unchanged conversion at pinned
revision `3ae1fba562d68ce5299ea32659e5973cf464e034`:
https://huggingface.co/darkid/cutsy-arabic-speech/tree/8b378f0a391941ea4caa72009ccd87896cf66766
Cutsy changes only the installer integration and native invocation (2026-12-01).
The original model and converted weights remain under CC-BY-4.0.


## Phosphor icon paths

Selected SVG paths in assets/reference-icons.json are adapted through the reference from Phosphor Icons.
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

The heading emoji PNGs ported from the frozen reference are Microsoft
Fluent Emoji 3D, MIT licensed, copyright Microsoft Corporation. The original
license and attribution are retained in `assets/emoji/LICENSE` and README.txt.

## Offline face detector

libfacedetection, BSD-3-Clause. Source: https://github.com/ShiqiYu/libfacedetection
The vendored source includes its model weights as C++ arrays.

By downloading, copying, installing or using the software you agree to this license.
If you do not agree to this license, do not download, install,
copy or use the software.


                  License Agreement For libfacedetection
                     (3-clause BSD License)

Copyright (c) 2015-2019, Shiqi Yu, all rights reserved.
shiqi.yu@gmail.com

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

  * Redistributions of source code must retain the above copyright notice,
    this list of conditions and the following disclaimer.

  * Redistributions in binary form must reproduce the above copyright notice,
    this list of conditions and the following disclaimer in the documentation
    and/or other materials provided with the distribution.

  * Neither the names of the copyright holders nor the names of the contributors
    may be used to endorse or promote products derived from this software
    without specific prior written permission.

This software is provided by the copyright holders and contributors "as is" and
any express or implied warranties, including, but not limited to, the implied
warranties of merchantability and fitness for a particular purpose are disclaimed.
In no event shall copyright holders or contributors be liable for any direct,
indirect, incidental, special, exemplary, or consequential damages
(including, but not limited to, procurement of substitute goods or services;
loss of use, data, or profits; or business interruption) however caused
and on any theory of liability, whether in contract, strict liability,
or tort (including negligence or otherwise) arising in any way out of
the use of this software, even if advised of the possibility of such damage.
## OpenCV.js image processing

@techstark/opencv-js 4.12.0-release.1, Apache-2.0.
Source: https://github.com/TechStark/opencv-js and https://github.com/opencv/opencv/tree/4.12.0
The unmodified runtime and embedded WebAssembly are pinned by bun.lock integrity.
License text is shipped in assets/licenses/opencv.txt. Used for grayscale, Canny
edges and resizing in the backend; no network, browser or Python is required.

## FFmpeg decoder and tone-mapping dependencies

FFmpeg 8.0.1 (GPL-3.0-or-later) source SHA-256: `05ee0b03119b45c0bdb4df654b96802e909e0a752f72e4fe3794f487229e5a41`.

dav1d 1.5.4: BSD-2-Clause. Source: https://code.videolan.org/videolan/dav1d/-/archive/1.5.4/dav1d-1.5.4.tar.bz2
Source SHA-256: `2abfb0c89212e6e4733a54e0ae509ec00a5b845a6360946f918806e14aedb011`.
The bundled `source/dav1d/COPYING` retains its complete copyright and license notices. FFmpeg uses libdav1d for AV1, and its built-in VP9 and HEVC decoders.

zimg 3.0.6: WTFPL. Source: https://github.com/sekrit-twc/zimg/archive/refs/tags/release-3.0.6.tar.gz
Source SHA-256: `be89390f13a5c9b2388ce0f44a5e89364a20c1c57ce46d382b1fcc3967057577`.
The bundled `source/zimg/COPYING` retains its license. zscale linearizes PQ/HLG input and converts Hable tone-mapped output to BT.709.

Permissive dependency source archives for dav1d, zimg, and OpenSSL 4 are not included. Their pinned source recipes and license notices are included. GPL/LGPL dependency source archives remain included in the bundle.
