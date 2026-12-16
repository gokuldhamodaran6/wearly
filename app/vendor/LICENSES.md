# Third-party files in `vendor/`

These files power the on-device avatar likeness (see `docs/avatar-likeness-spec.md`). They are copied unchanged from the
packages below and are loaded only by relative URL from this app; nothing is fetched from another host at run time.

| File | Bytes | Package and version | Licence |
|---|---|---|---|
| `human/human.js` | 1,583,774 | `@vladmandic/human` 3.3.6, `dist/human.js` (bundles TensorFlow.js 4.22.0) | MIT, (c) Vladimir Mandic; TensorFlow.js: Apache-2.0, (c) Google LLC |
| `human/models/blazeface.json` | 79,038 | `@vladmandic/human` 3.3.6, `models/` | Model: MediaPipe BlazeFace, Apache-2.0, (c) Google LLC; conversion MIT |
| `human/models/blazeface.bin` | 538,928 | same | same |
| `human/models/facemesh.json` | 95,845 | `@vladmandic/human` 3.3.6, `models/` | Model: MediaPipe Face Mesh, Apache-2.0, (c) Google LLC; conversion MIT |
| `human/models/facemesh.bin` | 1,477,958 | same | same |
| `human/models/blazepose-full.json` | 157,328 | `github.com/vladmandic/human-models` at commit `bc66dc5`, `models/` | Model: MediaPipe BlazePose GHUM (full), Apache-2.0, (c) Google LLC; conversion MIT |
| `human/models/blazepose-full.bin` | 6,339,202 | same | same |
| `human/models/selfie.json` | 83,670 | `github.com/vladmandic/human-models` at commit `bc66dc5`, `models/` | Model: MediaPipe Selfie Segmentation (PINTO model zoo conversion), Apache-2.0, (c) Google LLC; conversion MIT |
| `human/models/selfie.bin` | 212,886 | same | same |
| `face-data.js` | 28,017 | Converted from `google-ai-edge/mediapipe`, `mediapipe/modules/face_geometry/data/canonical_face_model.obj` | Apache-2.0, (c) The MediaPipe Authors |

Project pages: https://github.com/vladmandic/human, https://github.com/vladmandic/human-models, https://github.com/tensorflow/tfjs, https://github.com/google-ai-edge/mediapipe

Licence texts: MIT, https://opensource.org/license/mit; Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0

SHA-256 (first 12 hex digits), to check the copies: human.js `5f240e5d2d60`, blazeface.json `cd7bbfc07827`, blazeface.bin `dc9a97fdc50b`,
facemesh.json `b60ca26f4047`, facemesh.bin `3826da640b0a`, blazepose-full.json `543a8415032e`, blazepose-full.bin `5dd67d57f488`,
selfie.json `8b7f5f95c015`, selfie.bin `8f57aaa72dc0`, face-data.js `1b250dc21660`.

## three.js example modules

- vendor/three/GLTFLoader.js, vendor/three/RoomEnvironment.js: from npm package three@0.128.0 (examples/js), MIT licence, Copyright 2010-2021 three.js authors.
