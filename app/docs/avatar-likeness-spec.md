# Avatar likeness from a photo: requirements and design

Status: analysis complete, proof of concept run, ready to implement. Written 2026-12-16 by the technical analyst.
Audience: the developer who implements it, the tester who qualifies it, the agent who deploys it.
Scope: when a user uploads a photo of themselves, the app builds a 3D head that looks like them (geometry fitted to their face landmarks, texture taken from their own photo), mounts it on the existing parametric body in `avatar.js`, and estimates body proportions from a full-length photo. Everything runs in the browser. No external service at run time.

Everything marked **[verified]** was run in this workspace in headless Chrome (software WebGL) from a local static server, with every outside host blocked and a CSP that has no `unsafe-eval`. Everything marked **[not verified]** is a design decision that still needs the developer's or tester's confirmation.

Staged for the developer (outside the app folder, nothing here ships as is): `/home/claude/wardrobe/research/avatar-likeness/` with `vendor/` (the exact files to ship), `poc/` (the proof sources; `poc/head.js` is the reference implementation of section 3.5 to 3.8) and `licences/`.

---

## 1. Studio capture versus one photo

| | Studio pipeline (sports games) | This feature (one photo, in the browser) |
|---|---|---|
| Capture | Dozens to 100+ synchronised cameras around the head, even polarised light, several expressions | One phone photo, unknown lens, unknown light |
| Geometry | Photogrammetry gives millions of measured surface points, all round the head | 468 face landmarks predicted by a neural network; depth is a learned guess, the front of the face only |
| Topology | Artists retopologise the scan onto one shared head mesh so every player animates the same way | A fixed 468-vertex template (MediaPipe canonical face) is moved to the landmarks; the rest of the head is a generated shell |
| Texture | Lighting removed, baked into colour, normal, roughness and scattering maps at 4K to 8K | The photo itself, projected onto the mesh, 512 px, lighting and expression included |
| Skin and hair | Subsurface-scattering skin shader, hair cards or strands made by artists per person | Standard three.js material; a generic hair cap tinted with the colour sampled above the forehead |
| Body | Body scan or hand-tuned per athlete | Parametric body driven by height plus five measurements estimated from joints and silhouette |
| Effort | Rig, operators, days of artist time per head | Seconds, on the user's device |

**Quality ceiling, stated honestly.** From one photo there is no information about the sides or back of the head, so they are generic. The lighting of the photo is baked into the face (a warm room gives an orange face, a side light gives one dark cheek). The expression is baked in (a smile stays a smile, teeth are painted on). Hair is not reconstructed: the user gets a plain cap in their hair colour, so long hair, curls, a bun, a beard outline beyond the jaw, a turban or a hijab are not reproduced. Glasses are painted flat onto the face. Depth is approximate, so the profile view (nose, chin, brow) is closer to an average face than to the user. The result is a recognisable front and three-quarter view on a stylised body. It is not a digital double.

---

## 2. Chosen stack

### 2.1 Candidates opened and checked

All tarballs were downloaded with `npm pack` into `/tmp/avatar-research/` and opened.

| Candidate (version, licence) | What is inside | Verdict |
|---|---|---|
| `@vladmandic/human` 3.3.6, MIT | `dist/human.js` 1.58 MB (bundles TensorFlow.js 4.22.0, Apache-2.0) and `models/*.json + *.bin`: blazeface 0.54 MB, facemesh 1.48 MB, iris 2.6 MB, movenet-lightning 4.65 MB and others. **Weights are in the tarball.** | **Chosen.** WebGL backend needs no `.wasm`. File types are only `.js`, `.json`, `.bin`. |
| `github.com/vladmandic/human-models` (commit `bc66dc5`, MIT) | Extra models for Human as files in the repo: `blazepose-full` 6.34 MB, `blazepose-lite` 2.73 MB, `selfie` 0.21 MB, `facemesh-attention` 2.38 MB, and more. Reachable from this workspace via `raw.githubusercontent.com`. | **Chosen** for `blazepose-full` and `selfie`. (The npm package `@vladmandic/human-models` 3.0.4 also exists; it was not opened.) |
| `@mediapipe/face_mesh` 0.4.1633559619, Apache-2.0 | `face_mesh.js`, two `.wasm` (6.1 MB each), `face_mesh_solution_packed_assets.data` 3.99 MB (models inside), `.binarypb`. Weights are inside. | Workable alternative. Needs `.wasm`, `.data`, `.binarypb`; depends on WebAssembly being allowed by the host CSP. Emscripten glue falls back from `instantiateStreaming` to ArrayBuffer (string present in the glue), and there is a `locateFile` hook. Not chosen: riskier file types, about 16 MB for face plus about 15 MB for pose. |
| `@mediapipe/pose` 0.5.1675469404, Apache-2.0 | `pose.js`, two `.wasm`, `.data` 2.96 MB, `pose_landmark_lite/full/heavy.tflite` (2.8 / 6.4 / 27.7 MB), `.binarypb`. Weights inside. | Same as above. |
| `@mediapipe/selfie_segmentation` 0.1.1675465747, Apache-2.0 | `.tflite` 0.25 MB x2, two `.wasm` 5.6 MB. Weights inside. | Same as above. |
| `@mediapipe/face_detection` 0.4.1646425229, Apache-2.0 | `.tflite` models and `.wasm`. Weights inside. | Not needed. |
| `@mediapipe/tasks-vision` 1.4.0, Apache-2.0 | `vision_bundle.*` and `wasm/vision_wasm_internal.wasm` 14.75 MB. **No model files** (0 `.task`/`.tflite` in the tarball); models live on `storage.googleapis.com`, which answers 403 from this workspace. | Rejected: models not obtainable. |
| `@tensorflow-models/face-landmarks-detection` 1.0.6, `@tensorflow-models/pose-detection` 2.1.3, Apache-2.0 | Code only, 0 weight files; weights are fetched from `tfhub.dev` (blocked here). | Rejected: models not obtainable. |
| `@vladmandic/face-api` 1.7.15, `face-api.js` 0.22.2, MIT | Weights inside, but only 68 landmarks in 2D. | Rejected: too coarse for a mesh. |
| `onnxruntime-web` 1.31.1, MIT | Runtime only (`.wasm`), no face or pose models. | Rejected: no models, needs wasm. |

Not used on purpose: statistical 3D face models such as FLAME or the Basel Face Model would give better depth, but their licences are for non-commercial research.

### 2.2 Files to ship (11 files, 10,597,930 bytes, about 10.1 MiB)

Largest file 6.34 MB (limit 32 MiB). Whole feature fits in one publish call (limit 64 MiB). Copy the files unchanged from the staging folder; verify the SHA-256 prefixes.

| Source | Path in the app | Bytes | Licence | SHA-256 (first 12) |
|---|---|---|---|---|
| `@vladmandic/human@3.3.6` `package/dist/human.js` | `vendor/human/human.js` | 1,583,774 | MIT; bundles TensorFlow.js 4.22.0 (Apache-2.0) | `5f240e5d2d60` |
| same, `package/models/blazeface.json` | `vendor/human/models/blazeface.json` | 79,038 | Model: Google MediaPipe BlazeFace, Apache-2.0; conversion MIT | `cd7bbfc07827` |
| same, `package/models/blazeface.bin` | `vendor/human/models/blazeface.bin` | 538,928 | same | `dc9a97fdc50b` |
| same, `package/models/facemesh.json` | `vendor/human/models/facemesh.json` | 95,845 | Model: Google MediaPipe Face Mesh, Apache-2.0; conversion MIT | `b60ca26f4047` |
| same, `package/models/facemesh.bin` | `vendor/human/models/facemesh.bin` | 1,477,958 | same | `3826da640b0a` |
| `vladmandic/human-models@bc66dc5` `models/blazepose-full.json` | `vendor/human/models/blazepose-full.json` | 157,328 | Model: Google MediaPipe BlazePose, Apache-2.0; conversion MIT | `543a8415032e` |
| same, `models/blazepose-full.bin` | `vendor/human/models/blazepose-full.bin` | 6,339,202 | same | `5dd67d57f488` |
| same, `models/selfie.json` | `vendor/human/models/selfie.json` | 83,670 | Model: Google MediaPipe Selfie Segmentation (PINTO conversion), Apache-2.0; conversion MIT | `8b7f5f95c015` |
| same, `models/selfie.bin` | `vendor/human/models/selfie.bin` | 212,886 | same | `8f57aaa72dc0` |
| Converted from `google-ai-edge/mediapipe` `mediapipe/modules/face_geometry/data/canonical_face_model.obj` | `vendor/face-data.js` | 28,017 | Apache-2.0 (The MediaPipe Authors) | `1b250dc21660` |
| Written for this feature | `vendor/THIRD-PARTY-NOTICES.txt` | 1,284 | n/a | n/a |

Plus the developer's own new file `likeness.js` (section 5.1). `three.js` r128 stays on cdnjs as today.

`vendor/face-data.js` sets `window.W_FACE_DATA = { v, t, uv, rim }`: `v` = 468 x 3 canonical vertex positions (cm, y up, +z towards the viewer), `t` = 898 triangles (2,694 indices, counter-clockwise seen from the front), `uv` = 468 x 2 canonical texture coordinates (not used in version 1), `rim` = the 36 vertices of the face outline in loop order. The triangle list comes from the OBJ rather than from Human's own `faceTriangulation` (880 triangles) because the 880 list leaves a hole between the lips **[verified: 20-vertex inner-lip boundary loop]**; the 898 list has one boundary loop only, the outline **[verified]**.

### 2.3 Loading under the platform constraints

- No change to `index.html`. `likeness.js` injects `<script src="vendor/human/human.js">` and `<script src="vendor/face-data.js">` on first use (own files by relative path: allowed). The 10 MB is fetched only when a user starts "Build from photo". `avatar.js` injects `vendor/face-data.js` alone (28 KB) when a profile has a face.
- `human.js` is an IIFE that sets the global `Human`; the class is `Human.Human` **[verified]**. It contains no `eval` and no `new Function` **[verified: 0 matches, and it ran under a CSP without `unsafe-eval`]**.
- Configuration that makes every request relative and local **[verified: the only requests were the page's own files; the interception log of blocked requests was empty]**:

```js
const human = new Human.Human({
  backend: 'webgl',                    // no .wasm at all with this backend
  modelBasePath: 'vendor/human/models/',
  cacheModels: false,                  // rely on the HTTP cache, keep IndexedDB out of it
  debug: false, async: false, cacheSensitivity: 0, warmup: 'none',
  filter: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false },
  face: { enabled: true,
    detector: { modelPath: 'blazeface.json', rotation: false, maxDetected: 2, minConfidence: 0.2 },
    mesh: { enabled: true, modelPath: 'facemesh.json' },
    iris: { enabled: false }, attention: { enabled: false }, emotion: { enabled: false },
    description: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false } },
  body: { enabled: true, modelPath: 'blazepose-full.json', maxDetected: 1, minConfidence: 0.1 },
  segmentation: { enabled: false, modelPath: 'selfie.json' }
});
await human.load();
```

  Run each step with only the part it needs enabled (`human.detect(canvas, { face: { enabled: false } })` style overrides, or separate instances as the proof did; all instances share one TensorFlow.js engine).
- Never set `backend: 'wasm'`: that path fetches `tfjs-backend-wasm` binaries from `cdn.jsdelivr.net` (the only remote URL in the bundle that is ever fetched) and would be blocked.
- **Fallback when WebGL is not usable for inference:** catch the error from `load()`/`detect()` and retry once with `backend: 'cpu'` (pure JavaScript). **[verified: 468 landmarks, about 1.3 s per step on this machine]**
- Model weights are read with `fetch().arrayBuffer()`, so the MIME type does not matter **[verified with weights served as `text/plain`]**.
- **Fallback if the publisher refuses `.bin`:** rename each weights file (for example `facemesh.bin` to `facemesh.weights.txt`) and change the one string in `weightsManifest[0].paths` inside the matching `.json`. Keep the `.json` file names exactly as they are: Human picks its post-processing code from the model file name. **[verified: all three models loaded from renamed weights]** If binary content is refused under every extension, the last resort is base64 inside a `.js` file decoded to a `Blob`, which needs a custom `tf.io` handler: **[not verified]**, do not build it unless needed.
- No Web Worker in version 1: inference runs on the main thread behind a spinner (about 1 to 8 s for the first run while shaders compile, well under 1 s afterwards in the proof). Moving it to a worker (own file, `OffscreenCanvas`) is a later optimisation. **[not verified]**

---

## 3. Processing pipeline

All of this lives in the new `likeness.js` (analysis) and in `avatar.js` (building the head). Coordinates: image space is x right, y down, z away from the camera (Human's `face.mesh[i] = [x, y, z]` in input pixels, z in the same unit, negative towards the camera). Avatar space is metres, feet on y = 0, front is +z, `h` = height in metres, `k = h / 1.7` (as in `avatar.js`).

### 3.1 Input

1. `File` from `W.ui.pickFiles({ accept: 'image/*' })`. Decode through an `<img>` (as `W.img.resize` does) so EXIF rotation is applied. Reject files that do not decode with a plain message (HEIC on desktop Chrome is the usual case).
2. Keep two canvases in memory: `work` (longest side 1280, used for pose and segmentation) and the full-resolution decode (used for the face crop). Neither is stored.

### 3.2 Finding the face when the photo may be full-length

A face that is 50 to 100 px wide in a tall photo is not found reliably by running the face detector on the whole frame **[verified: on the 392 x 964 test photo the whole-frame run returned a wrong box]**. Use the body to find the head:

1. Run BlazePose on `work`. It returns 39 key points: the 33 MediaPipe ones plus 6 derived ones with score 0; ignore those 6. Names used below: `nose, leftEye, rightEye, leftEar, rightEar, leftShoulder, rightShoulder, leftHip, rightHip, leftKnee, rightKnee, leftAnkle, rightAnkle, leftHeel, rightHeel, leftFoot, rightFoot`.
2. If nose/eyes/ears (score > 0.5) and both shoulders are found: head crop = square centred on the mean of the head points, side `= max(48, 1.25 x shoulder joint distance)`, clamped to the image. Draw it to 512 x 512.
3. If no body is found (close-up portrait): use the whole image, centre-cropped to a square, as the head crop. If that also finds no face, try three overlapping squares of side = image width down the top 60 % of the image.
4. **Pass 1:** `human.detect(headCrop)` with only face enabled. Take `face[0].mesh` (468 points).
5. **Pass 2 (tight crop):** bounding box of the 36 rim landmarks; square of side `1.6 x max(width, height)` centred on it, mapped back to the full-resolution image; draw to a 512 x 512 canvas pre-filled with `#808080` (the square may leave the image). Detect again. These landmarks, in this 512 px texture space, are the result. **[verified: face fills about 60 % of the texture; scores 0.90 / 1.00]**

Quality gates (reject = show the message, store nothing):

| Check | Rule | Message |
|---|---|---|
| No face | no result in any attempt | "We could not find a face in that photo. Use a clear, front-facing photo." |
| More than one person | `maxDetected: 2` returns 2 faces above 0.6 **[not verified]** | "Use a photo with only you in it." |
| Detector confidence | `boxScore < 0.6` or `faceScore < 0.8` | same as no face |
| Head turned | `abs(yaw) > 20` or `abs(pitch) > 20` degrees (3.4) | "Face the camera straight on." |
| Face too small | eye span (landmarks 33 to 263) in **source** pixels < 40: reject. 40 to 90: accept with `quality.level = 'low'`. 90 or more: `'good'` | low: "This face is small in the photo, so it will look soft. A close-up selfie gives a sharper result." |
| Too dark or burnt out | mean luma of the skin patches (3.9) outside 50 to 230 | "The photo is too dark (or too bright) on your face." |

On the product owner's test photo the eye span is 48 source pixels, so it lands in `'low'`: the face texture is a 3.8x enlargement. **Recommend two inputs in the UI: a close-up selfie for the face and the full-length photo for the body.** The full-length photo alone works but looks soft.

### 3.3 Landmark indices used

- Frame, left to right pairs (image left first): 33/263 outer eye corners, 133/362 inner eye corners, 61/291 mouth corners, 234/454 cheek edge by the ears, 58/288 jaw angles.
- Vertical: 10 top of forehead, 152 chin, 168 between the eyes, 1 nose tip.
- Rim loop (36, order matters, counter-clockwise seen from the front, from the subject's left ear over the forehead): `356, 389, 251, 284, 332, 297, 338, 10, 109, 67, 103, 54, 21, 162, 127, 234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454`.
- Skin patches: 205, 425 (cheeks), 50, 280 (cheek bones), 187, 411 (lower cheeks), 151 (forehead).
- Hair strip: above 10 along the direction 152 to 10.

### 3.4 Head pose and normalisation to the canonical face

With `P(i) = [x, -y, -z]` of landmark i (flip to y up, z towards the viewer):

```
ex = normalise( sum over the 5 pairs (a,b) of normalise(P(b) - P(a)) )
ey0 = P(10) - P(152);  ez = normalise(ex x ey0);  ey = ez x ex
yaw   = atan2(ez.x, ez.z)      pitch = asin(-ez.y)      roll = atan2(ex.y, ex.x)      (degrees for the gates)
U(i)  = s * [ P(i).ex, P(i).ey, P(i).ez ]
s     = mean over pairs (33,263) (234,454) (10,152) (61,291) (168,152) of |C(a)-C(b)| / |P(a)-P(b)|
```

`C(i)` is the canonical vertex from `W_FACE_DATA.v` (cm). Translate so the mid point of 33 and 263 matches the canonical one. This removes roll, yaw, pitch, position and size, so `U` is the user's face in canonical centimetres.

Depth is the weak part of the network's output, so it is tamed:

```
gz   = clamp( (C(1).z - mean(C(234).z, C(454).z)) / (U(1).z - mean(U(234).z, U(454).z)), 0.7, 1.8 )
V(i).x = U(i).x          V(i).y = U(i).y          (the user's own outline and feature positions)
V(i).z = C(i).z + 0.6 * ( gz * U(i).z - C(i).z )  (60 % the user's depth, 40 % the average face)
```

On the test photo `gz` came out at 1.3 to 1.5 (the network's depth is flatter than the canonical face) **[verified]**. The 0.6 is tunable; lower it if profiles look noisy.

Recommended smoothing **[not verified]**: mirror-average the 36 rim vertices and their direct neighbours across x = 0 (pairs are symmetric in the canonical data: find each vertex's mirror by nearest canonical position with x negated). The proof without it showed a faint crease along one side of the rim.

### 3.5 From canonical centimetres to the avatar head

The existing head in `avatar.js` is 0.154 k wide with eyes at 0.942 h, nose tip near z = 0.111 k and chin near 0.87 h. The canonical face is 15.3 cm wide at 234/454, so the scale is simply centimetres to metres times k:

```
world(p) = [ p.x * 0.01 k,
             0.942 h + (p.y - 2.664) * 0.01 k,          (2.664 = canonical eye line)
             (p.z + 2.436) * 0.01 k + 0.012 k ]         (-2.436 = canonical z of 234/454)
```

Check with the canonical values: chin lands at 0.871 h, forehead top at 0.975 h, nose tip at z = 0.111 k, cheek edge at x = 0.077 k: the same places as today's primitive head **[verified numerically]**.

When a face is present, `avatar.js` does **not** build: the head loft (`hk`), the nose ball, the eye and brow balls, the mouth, the old hair cap. It keeps the ears (move them to x = +/- `rxE`, see 3.6) and the neck (the torso loft already runs up to 0.9 h, which ends inside the new head). The old ellipsoid cannot stay: it would stand up to 20 mm in front of the eye sockets and 37 mm behind the chin **[verified numerically]**.

### 3.6 Closing the head: a shell grown from the rim

One `BufferGeometry` holds the face mask and the rest of the head, so normals and shading are continuous.

Mask: positions `world(V(i))` for i = 0..467, index = `W_FACE_DATA.t` unchanged (front faces already point to +z).

Shell: for each rim vertex `R_i` (world position), with `yc = 0.935 h`, `ze = -0.01 k`, `zb = -0.103 k`, `yp = yc + 0.004 h`:

```
rxE  = max(0.079 k, 1.02 * max|R_i.x|)                       (head a little wider than the face)
yTop = max(1.0 h, max R_i.y + 0.02 h)      yLow = min(0.882 h, min R_i.y + 0.011 h)
a_i  = atan2(R_i.y - yc, R_i.x)
E_i  = [ rxE cos a_i,  yc + (sin a_i >= 0 ? yTop - yc : yc - yLow) * sin a_i,  ze ]     (equator loop, a coronal outline through the ears)

d_i  = normalise( R_i - mean of the non-rim vertices that share a triangle with R_i )   (the mask's own outward direction)
L_i  = |E_i - R_i|
Front part, t in [0,1], cubic Bezier:  B0 = R_i,  B1 = R_i + d_i L_i/3,  B2 = E_i + [0, 0, L_i/3],  B3 = E_i
Back part,  t in [1,2], quarter ellipsoid with c = cos((t-1) pi/2), s = sin((t-1) pi/2):
            [ E_i.x c,  yp + (E_i.y - yp) c,  ze + (zb - ze) s ]
```

Sample t at `0.25, 0.5, 0.75, 1, 1.2, 1.4, 1.6, 1.8, 2` (9 rings of 36 vertices; the last ring collapses to the back pole). Connect ring to ring with quads; for vertices a = prev[i], b = prev[i+1], c = cur[i], d = cur[i+1] the outward-facing triangles are `(a, d, b)` and `(a, c, d)` **[verified: all 324 shell normals point away from the head centre]**. Call `computeVertexNormals()` once on the whole geometry. Total about 790 vertices, 1,550 triangles.

The jaw underside rises from the chin (0.871 h) to 0.882 h behind it, so the neck top (0.9 h, radius 0.052 k) is hidden inside the head.

Hair: a second geometry on the same surface function, pushed out from the centre `(0, yc, ze)` by a factor 1.065 and raised 0.002 h, sampled at t = `0, 0.25, 0.5, 0.75, 1, 1.2, 1.4, 1.6, 1.8, 2` but with each meridian clamped to its hairline start `t >= start_i`:

```
start_i = 0.3                                              if R_i.y >= 0.947 h   (forehead and temples)
        = 1.0                                              if R_i.y >= 0.925 h   (in front of the ears: hair starts behind them)
        = min(1.75, 1.0 + 0.75 (0.925 h - R_i.y) / (0.055 h))   otherwise          (nape)
```

Material: the existing hair material with colour `profile.face.hair` (fallback `#2A211D`), `DoubleSide`. If a hat is worn, scale the hat's x/z by 1.09 so the hair does not poke through **[not verified]**.

### 3.7 Texture: the user's own photo, with the seam blended to skin tone

UVs: mask vertex i gets `u = x_i / S`, `v = 1 - y_i / S` from the landmark's own position in the texture (S = texture size; `CanvasTexture.flipY` stays true). All shell vertices get the UV of one texel that is pure skin tone, `(2/S, 1 - 2/S)`.

Bake (2D canvas, at mount time in `avatar.js`, so a later change of `profile.skinTone` needs no new photo):

1. Canvas S x S (S = 512). Fill with `profile.skinTone`.
2. Mask canvas: fill the rim polygon in white, shrunk 10 % towards its centroid. Blur it by drawing it into a canvas of S/12 and back up with image smoothing (this works everywhere; `ctx.filter` does not work in older Safari).
3. Photo canvas: draw the stored face image; if `profile.skinTone` differs from `face.skinSampled`, multiply each channel by `skinTone_c / skinSampled_c` (clamp the factor to 0.5..2) so the face follows the chosen tone; then `globalCompositeOperation = 'destination-in'` with the mask.
4. Draw the photo canvas over the skin fill. Result: face in the middle, fading to flat skin tone before the rim, flat skin tone in the corner the shell samples. **[verified, without the channel gain]**

Material **[verified visually]**: `MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35, color: new THREE.Color(0.65, 0.65, 0.65), roughness: 0.7, metalness: 0 })` with `tex.encoding = THREE.sRGBEncoding`. The photo already contains lighting; a fully lit material would shade it twice and a fully unlit one would look pasted on. The 0.35 / 0.65 split is tunable.

The image loads asynchronously (`new Image()` from `face.textureUrl || W.img.url(face.texture)`; `/_blob/<id>`, `data:` and `blob:` are all allowed and none taints the canvas). Until it has loaded, and if it fails, show the old primitive head.

### 3.8 What is stored as the face texture

After pass 2, before saving, replace every pixel outside the rim polygon dilated by 12 % with `#808080`. The stored image then contains the face only: no background, no other people, no room. Export as JPEG and save with `W.img.save(blob, 512)`. Measured size: 7 to 11 KB at 512 px. Because `W.img.save` may fall back to a 420 px data URL, landmarks are stored in units of the texture size, not in pixels (4).

### 3.9 Skin tone and hair colour

Skin: for each patch landmark read a square of half-size `max(2, 0.06 x eye span)` px from the texture canvas; pool all pixels; sort by luma; drop the darkest 25 % (beard, shadow, glasses rim) and the brightest 10 % (highlights); average the rest per channel; write as `#RRGGBB`. This becomes `face.skinSampled` and is offered as `profile.skinTone` (the user can change it with the existing colour input; 3.7 step 3 keeps the face matching).

Honest note: the value is the skin **as lit in that photo**. The test photo, taken in warm light next to a red wall, sampled `#E0843D`, which is far more orange than the person. Show the sampled colour next to the colour input and say "Adjust if the photo's light changed your skin colour". **[verified]**

Hair: sample a strip from 16 % to 26 % of the face height above landmark 10, 24 % of the face height wide; sort by brightness; average the 20th to 70th percentile. Test photo: `#130301`. If fewer than 8 samples are inside the image, store `null`. A bald head or a hat gives the wrong colour, so the preview has a hair colour input.

### 3.10 Body proportions from the full-length photo plus stated height

Inputs: BlazePose key points and the Selfie segmentation mask on `work` (`const t = await human.segmentation(canvas)`: tensor `[H, W, 4]`, person where the last channel > 127; dispose it after reading **[verified]**), and `heightCm` typed by the user (required; without it there is no scale).

```
yEye  = mean y of leftEye, rightEye          yHeel = mean y of leftHeel, rightHeel
yTop  = first mask row with more than 2 person pixels
Hpx   = mean( (yHeel - yEye) / 0.936 ,  (yHeel - yTop) * 0.98 )        eye height is 93.6 % of stature; 2 % allowance for hair
pxPerCm = Hpx / heightCm
```

Use the heels, not the bottom of the silhouette: toes project below the heels when the camera looks down **[verified: 916 px silhouette against 805 and 812 px by the two formulas above]**.

| Field | Formula | Stated uncertainty |
|---|---|---|
| `shoulders` | `1.18 x distance(leftShoulder, rightShoulder) / pxPerCm` (joint centres to shoulder points; 1.18 is an empirical constant to calibrate) | +/- 3 cm |
| `hips` | row at `yHip` = mean hip-joint y. Width w = the run of person pixels that contains the mid x of the hips. `C = pi * w * sqrt((1 + r^2) / 2)` with depth ratio r = 0.72 | +/- 8 cm |
| `waist` | row at `yShoulder + 0.67 (yHip - yShoulder)`, same run rule, r = 0.74 | +/- 8 cm |
| `chest` | row at `yShoulder + 0.30 (yHip - yShoulder)`, run clipped to the span between the two shoulder joints, r = 0.70 | +/- 10 cm |
| `inseam` | `(yHeel - yHip) / pxPerCm - 0.055 x heightCm` (hip joint to crotch) | +/- 4 cm |

The ellipse formula and the ratios 0.70 / 0.74 / 0.72 are exactly the ones `dims()` in `avatar.js` uses in reverse, so the avatar's front silhouette reproduces the measured width. `build`: `b = chest / (94 x heightCm / 170)`; below 0.96 `'slim'`, above 1.05 `'broad'`, else `'regular'`.

Confidence flags (each one is shown to the user; a flagged field is filled only if the user accepts it):

- **Perspective:** `(yHip - yEye) / (yHeel - yEye)` should be 0.44 +/- 0.04. Outside: "The camera was too close or too high, so leg length cannot be trusted." Do not fill `inseam`. The test photo gives 0.52 (taken from close, looking down) and would give an inseam about 10 cm short **[verified]**.
- **Not standing straight on:** shoulder line more than 6 degrees from horizontal, or hip-joint distance / shoulder-joint distance outside 0.5 to 0.85.
- **Arms against the body or loose clothing:** at the waist row the run is wider than 0.95 x the shoulder row run. "Your arms or clothes hide your waist." Do not fill `waist` or `chest`. The test photo (open blazer, hands in pockets) triggers this.
- **Missing points:** any needed key point with score < 0.5: do not fill the fields that use it.

All five values are estimates of a clothed body from one view. They go into the **form** as a draft labelled "estimated from photo, +/- n cm", never straight into the profile; the user saves with the existing button. A tape measure always wins. If a side photo exists, a later version can measure the depth instead of assuming r **[not built]**.

---

## 4. Data and privacy

Principles, consistent with `CONTRACT.md` (private collections, no body data in shares, AI optional):

- **On the device only.** Detection, mesh fitting, texture and measurements are computed in the browser. This feature makes no `W.ai` call and no network request other than loading the app's own files. The tester proves this with request interception (5.3, AC1).
- **Stored, in the private `profile` doc only:**

```
profile.face = {
  v: 1,
  texture: ref,                 // W.img.save of the masked 512 px face crop (3.8)
  lm: [1404 integers],          // 468 x (x, y, z) in units of texture size x 10000; z negative towards the camera
  skinSampled: '#RRGGBB',
  hair: '#RRGGBB' | null,
  quality: { level: 'good'|'low', eyeSpanPx, yaw, pitch, roll, score },
  createdAt: 'YYYY-MM-DD'
}
profile.settings.faceConsent = 'YYYY-MM-DD'    // date the user agreed
```

  About 6 KB of landmarks and one image of about 10 KB. Nothing else: not the original photo, not the head crop, not the segmentation mask, not the pose key points. The full-length photo follows the existing `keepBodyPhotos` setting unchanged.
- **Never leaves the profile.** `profile.face` must never be copied into `shares`, `feedback`, an outfit, a trip or an AI prompt. Share snapshots stay as defined in the contract.
- **Sensitive by nature.** A face image plus a face-geometry array is the kind of data that several privacy laws treat as biometric. Treat it like the body photos: private space only, explicit opt-in, one-tap delete.
- **Consent wording** (modal before the first file picker; buttons "Choose photo" and "Not now"):

  > **Build your face for the avatar**
  > Pick a clear, front-facing photo of yourself. Your photo is analysed on this device. It is not sent to an AI or to anyone else.
  > We save two things in your private space: a small picture of your face and the face shape we measured from it. They are used only to draw your avatar. The photo itself is not kept.
  > You can delete your face model at any time in My body. Only use a photo of yourself.

- **Delete paths (all must remove the image with `W.img.remove(face.texture)` and then save `face: null`):**
  1. "Delete my face model" in My body (new).
  2. "Retake" replaces it: save the new one first, then remove the old image.
  3. Existing "Delete body photos and measurements" in `views/tryon.js` **and** in `views/settings.js` (line 263): must also delete the face model, and the confirm text must say so.
  4. Any "delete everything / reset" path in `views/settings.js`.
  5. `views/settings.js` export includes `profile.face` (say so in the export text: it already warns about measurements and photos). Import must validate it: `lm` is an array of exactly 1404 finite numbers, `texture` is a string that `W.img.url` accepts, colours pass `W.ui.safeHex`; otherwise drop `face`.
  Items 3 to 5 touch a file another developer owns; raise them with the lead.
- Reading back: `avatar.js` validates `profile.face` the same way before using it (stored data is untrusted) and falls back to the primitive head on any failure.

---

## 5. API and UI changes

### 5.1 New file `likeness.js` (owned by the implementing developer)

Loaded lazily by `views/tryon.js` with a script tag (relative path). Exposes:

```js
W.likeness = {
  async load(onStep),                 // injects vendor scripts, creates Human, loads models; onStep('tools'|'find'|'map'|'build')
  async face(fileOrBlob),             // -> { ok: true, face: { lm, skinSampled, hair, quality }, textureBlob }   (nothing saved yet)
                                      //  | { ok: false, code: 'no-face'|'many-faces'|'turned'|'too-small'|'dark'|'unreadable'|'load-failed', message }
  async body(fileOrBlob, heightCm),   // -> { ok: true, measurements: {shoulders, chest, waist, hips, inseam}, plusMinus: {...}, build, flags: [{code, message}] }
                                      //  | { ok: false, code, message }
  release()                           // drop the Human instance and its tensors when the view is left
};
```

Rules: under about 600 lines; no `innerHTML`; every failure returns a plain message with a next step; WebGL failure retries on `cpu`; a second call while one runs is rejected.

### 5.2 `avatar.js`

- `mount(el, { profile, ... })` and `setProfile(profile)` read `profile.face`. No face, invalid face, texture not loaded or `W_FACE_DATA` missing: exactly today's behaviour.
- New optional field for previews: `profile.face.textureUrl` (a `blob:` or `data:` URL) wins over `W.img.url(profile.face.texture)`.
- 3D: sections 3.5 to 3.7. Dispose the head geometry, hair geometry, texture and material in `clear()`. Keep one cached baked texture per (texture ref, skin tone) so `setItems` does not re-bake.
- 2D SVG fallback: when a face is present and the figure faces front, draw the face in the head oval: an SVG `<image>` with `href` = the same URL, clipped by a `<clipPath>` ellipse equal to the head oval, positioned so the rim bounding box (from `lm`) fills the oval; no eye and mouth marks. From behind: unchanged hair oval. Hair colour from `face.hair`.
- State for callers and tests: `el.setAttribute('data-avatar-face', 'none' | 'loading' | 'photo' | 'error')`.
- New handle method `setFocus('head' | 'body')`: `'head'` frames the camera on the head (target y = 0.93 h, distance about 0.47 h for the 28 degree camera); the SVG fallback changes its `viewBox` to the head. Default `'body'`.
- `aria-label` gains ", with your face" when the photo head is shown.
- Contract update for the lead: add `face` to the profile shape, `setFocus` and `data-avatar-face` to the Avatar API section.

### 5.3 `views/tryon.js`, "My body" tab

New card **My face**, above "My measurements":

- **No face yet:** one paragraph ("Build a 3D face from a photo so the avatar looks like you. It is made on this device."), button "Build from photo" (`icon: 'cam'`). First use opens the consent modal (4). Then the file picker.
- **Working:** button disabled, `W.ui.spinner()` with the step text: "Loading the face tools (about 10 MB, first time only)", "Finding you in the photo", "Mapping your face", "Building your 3D head".
- **Preview (not saved yet):** an avatar mounted with `setFocus('head')` and a draft profile using `textureUrl`; drag to turn; quality line (`'low'`: the soft-face message); "Skin tone" and "Hair colour" colour inputs preset from the samples; buttons "Use this face" (primary: `W.img.save(textureBlob, 512)`, then `saveProfile({ face, skinTone })`), "Try another photo", "Cancel". Cancel and leaving the view discard everything and revoke the blob URL.
- **Face saved:** small head preview, "Built on <date>", buttons "Retake" and "Delete my face model" (`W.ui.confirm('Delete your face model?', 'This removes the saved face picture and face shape. Your avatar goes back to a plain face. This cannot be undone.', 'Delete')`).
- Errors use the messages of 3.2 inside the card (not only a toast), each with the next action.

Existing photos card: add "Estimate on this device" next to "Estimate from photos". It needs a height and a front photo, calls `W.likeness.body`, fills the form fields that are not flagged, lists each flag as a sentence, and ends with "Estimated from your photo, give or take a few centimetres. Check with a tape measure, then press Save my body profile." It never overwrites a field the user has typed in this visit without asking. It works when `W.ai.canSee()` is false, which gives the manual path a second automatic option.

Do not redraw the My body form while the user types (contract rule): the face card redraws on its own.

### 5.4 Acceptance criteria (headless Chrome, software WebGL, `--use-angle=swiftshader --enable-unsafe-swiftshader`)

Serve the app folder from a local static server. Intercept every request: allow the server, fulfil the cdnjs three.js URL from a local copy, abort and record anything else. Use a local test portrait and a local full-length photo that are **not** inside the app folder (the product owner's photo may be used as local input only).

| # | Check | Pass when |
|---|---|---|
| AC1 | Run a full face build and a body estimate | The list of aborted requests is empty. Every model request is a relative URL under `vendor/`. No console error. |
| AC2 | Same, with the response header `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com; connect-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'` | Same result as AC1 (no eval, no wasm needed). |
| AC3 | `W.likeness.face(testPortrait)` | `ok === true`, `face.lm.length === 1404`, all finite, `quality.score >= 0.8`, `skinSampled` and `hair` match `/^#[0-9a-f]{6}$/i`, `textureBlob.size` between 2 KB and 200 KB. |
| AC4 | Gates | A photo with no person returns `code: 'no-face'`; a 2-person photo returns `'many-faces'`; a non-image file returns `'unreadable'`. In all three the profile is unchanged and no image was saved. |
| AC5 | Press "Use this face" | `W.store.profile().face` has exactly the keys of section 4; `W.img.url(face.texture)` loads as an image; `settings.faceConsent` is a date. |
| AC6 | Mount the avatar with that profile, wait for `data-avatar-face="photo"` | Front view (0 degrees): inside the head box of the canvas, at least 200 distinct colours and no pixel run of the old dark eye balls; at 180 degrees the centre of the head box is within 12 per channel of `face.hair`. A screenshot at 0, 45, 90 and 180 degrees is attached to the test report for human review. |
| AC7 | Change `profile.skinTone` and call `setProfile` | Neck and head-shell pixels change to the new tone; the cheek centre changes in the same direction; no visible seam line (max colour step across the rim under 25 per channel along 5 sampled rim crossings). |
| AC8 | Force the fallback (`window.THREE = undefined` before mount) | `data-avatar="2d"`, the SVG contains one `<image>` inside a `clipPath` in the head; turning to 180 degrees removes it. |
| AC9 | Delete my face model | `profile.face` is null, `W.img.remove` was called with the old ref, the avatar shows `data-avatar-face="none"` and the primitive face. Same for "Delete body photos and measurements". |
| AC10 | `W.likeness.body(fullLength, 175)` | `ok === true`; every returned measurement is within the avatar's accepted ranges (`dims()` limits); each has a `plusMinus`; flags are an array. With the product owner's photo: flags include perspective and arms/clothing, and `inseam`, `waist`, `chest` are not filled into the form. |
| AC11 | Break WebGL inference (stub `HTMLCanvasElement.prototype.getContext` to return null for `webgl`/`webgl2` after the avatar mounted) | The face build still succeeds through the `cpu` backend, or fails with the plain "could not start" message and stores nothing. |
| AC12 | Layout | The face card and preview work at 360 px and 1440 px; all buttons are real buttons with labels, 44 px targets; progress and errors are announced (`aria-live`). |
| AC13 | Syntax and limits | `node --check` passes for every changed file; no file over 32 MiB; file count under 256; `du` of `vendor/` is 10.6 MB +/- 0.1. |
| AC14 | Sharing | Create a share and an export with a face saved: the share doc contains no `face`, `lm` or texture ref. |

Reference timings from the proof on this machine (software rendering): models load in about 0.3 s from localhost; first pose run 2 to 8 s, first face run 2 to 3 s, repeat runs 0.2 to 0.6 s; CPU backend about 1.3 s per step.

### 5.5 What cannot be verified in headless Chrome

- Whether the avatar actually looks like the person: a human has to judge it, with photos of several different people.
- Behaviour across skin tones, ages, beards, glasses, head coverings and make-up. Needs a consented, varied photo set.
- Real phones: speed, memory, the number of WebGL contexts allowed at once (the avatar uses one, inference another), iOS Safari and Android Chrome specifics, behaviour when the tab is backgrounded mid-build.
- The phone file picker and camera capture, EXIF rotation of real phone photos, HEIC files.
- The host's real CSP (the proof used a strict stand-in) and whether the publisher accepts `.bin` files and the 6.3 MB file.
- First-load time for 10 MB on a mobile connection.
- Colour fidelity on real displays.

---

## 6. Risks, and what to tell the product owner

**In plain words for the product owner.** Sports games get their faces by putting each athlete in a room with dozens of cameras and then having artists spend days on that one head. We have one phone photo and a few seconds on the user's own device. What we can deliver: the user's real face, from their own photo, on the front of a 3D head, on a body sized from their height and estimated proportions, wearing their clothes. From the front and at an angle it is recognisably them. From the side it is roughly them. From the back it is a generic head. The hair is a simple cap in their colour, not their hairstyle. The lighting and the expression of the photo stay in the face. It will look like a good avatar with their face, not like a game-quality scan. With your own full-length test photo the face came out soft, because your face is only about 50 pixels wide in it; a close-up selfie fixes that.

| Risk | Effect | Mitigation |
|---|---|---|
| Expectation gap against game likenesses | Disappointment at first use | Say what it is in the card text; show the preview before saving; ask for a selfie, not a distant photo |
| Small face in a full-length photo | Blurry face (test photo: 3.8x enlargement) | Quality gate and message; two-photo flow (selfie + full length) |
| Baked lighting and colour cast | Orange, grey or half-shadowed face; skin tone sampled wrong (test: `#E0843D`) | Photo guidance (daylight, facing a window); editable skin tone with the face following it |
| No hair reconstruction, glasses flattened | Biggest visible difference from the person | Hair colour only in version 1; later: a few hair-shape presets the user picks |
| Depth is a guess | Profile view is close to an average face | 40 % blend to the average face; do not promise side likeness |
| Photo taken close and from above | Legs measured short (test photo: about 10 cm) | Perspective flag; inseam not filled; guidance: camera at waist height, 2.5 to 3 m away |
| Clothes and arm position | Chest and waist can be 10 cm off or unusable | Flags; fields left empty; fitted clothes and arms slightly out; tape measure wins |
| Face data is sensitive | Legal duties in some places (biometric privacy laws, including in Illinois and the EU) even though processing is on the device, because the result is stored in the app's storage | Opt-in consent text, minimal storage, delete paths, never shared. **Get legal advice before offering this to the public; this document is not legal advice.** |
| Someone uploads another person's photo | An avatar of a person who did not agree | Consent text says "only use a photo of yourself"; data stays private to that user |
| Detection quality differs between people | Failures or poor fits for some faces (the models are Google's, not retrained; any bias in them is inherited) | Test with varied photos; always keep the plain avatar and the manual path |
| Publisher refuses `.bin` or the host CSP differs from the stand-in | Feature cannot load | Rename fallback (2.3, verified); CPU backend fallback; feature is lazy, so the rest of the app is unaffected |
| 10 MB download, phone memory | Slow first use, possible crash on old phones | Lazy load on click with a size note; `release()` after use; one build at a time |
| Third-party library upkeep | `@vladmandic/human` 3.3.6 (last published 2025-08) is one maintainer's project | Files are vendored and pinned by checksum; nothing loads from a CDN |
| Rim crease and hairline artefacts | Visible line near the jaw from some angles (seen in the proof on one side) | Mirror-average the rim (3.4), tune the Bezier, human review of AC6 screenshots |

**Ways to close more of the gap later** (none are in this version): a guided three-photo capture (front, left, right) to texture the sides of the head; hair-shape presets; a higher-detail body mesh; a measured depth from a side photo; a worker for inference. A step change in likeness would need large reconstruction models that run on a server, which the current "no external service" rule excludes.
