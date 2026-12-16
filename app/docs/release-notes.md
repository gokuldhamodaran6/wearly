# Release notes: likeness from photo

Prepared 2026-12-16 by the deployment engineer. Nothing was published and no app code was edited. Full data: `docs/release-manifest.json`.

## Verdict: go, with one open condition

Every check passed. The one thing that could not be checked from here is whether the host accepts the four `.bin` model files; the fallback is below.

## What ships

- 26 files, 10,998,630 bytes (10.49 MiB). Limits: 256 files, 64 MiB total, 32 MiB per file. Largest file: `vendor/human/models/blazepose-full.bin`, 6,339,202 bytes (6.05 MiB).
- Extensions: `.js` 15, `.json` 4, `.bin` 4, `.html` 1, `.css` 1, `.md` 1 (`vendor/LICENSES.md`). `docs/` is not shipped.
- The 10 vendored files match the checksums and sizes in `vendor/LICENSES.md`. Each `.bin` has exactly the length its model JSON expects.

## Network and code safety

- Load-time requests to other hosts: Google Fonts stylesheet (`index.html` line 9, which pulls fonts from `fonts.gstatic.com`) and three.js r128 from cdnjs (line 24). Both are on the allowed list and unchanged.
- Run-time requests: own files by relative URL only. No request to any other host as shipped.
- Watch item: `vendor/human/human.js` contains a default path to `cdn.jsdelivr.net` for the wasm backend. It is used only if the backend is set to `wasm`. `likeness.js` uses `webgl` (line 28) and falls back to `cpu` (line 62), so it is never requested. Do not switch to `wasm`.
- App code has no `eval`, `new Function`, `document.write`, `innerHTML`, service worker, worker, camera or microphone call.
- Inside `human.js` only, and not reached with this configuration: one indirect eval in a Node.js-only worker shim (the spec's "no eval" search missed this form; the tester's run under a CSP without `unsafe-eval` passed), the library's webcam helper (`getUserMedia`, never called; photos come from a file picker), and wasm worker code.

## Run-time file references

All 25 references resolve to a manifest file with matching letter case: 13 from `index.html`, `../likeness.js` from `views/tryon.js` line 12, `vendor/human/human.js` and `vendor/face-data.js` from `likeness.js` line 52, `vendor/face-data.js` from `avatar.js` line 8, four model JSON files from `likeness.js` lines 42 to 47, and four `.bin` files named inside those JSON files.

## If the host refuses `.bin`

From `docs/avatar-likeness-spec.md` section 2.3, verified there:

1. Serve each weights file under a new name, for example `facemesh.weights.txt` (same bytes).
2. Change the one string in `weightsManifest[0].paths` in the matching JSON: `blazeface.json` line 288, `facemesh.json` line 270, `blazepose-full.json` line 399, `selfie.json` line 391.
3. Keep the `.json` names as they are. `likeness.js` needs no change: it sets only the folder (line 42) and the JSON names (lines 44, 46, 47).

Editing the JSON files changes their checksums against `vendor/LICENSES.md`. The last resort (base64 in a `.js` file) is not built and not verified.

## Other checks

- `node --check` passes for all 15 `.js` files, including `human.js` (0.07 s). The four model JSON files parse.
- No image file of any kind exists under `/home/claude/wardrobe/app/`, and no text file embeds image data.

## Rollback

- New (12): `likeness.js`, `vendor/LICENSES.md`, `vendor/face-data.js`, `vendor/human/human.js`, and the eight files in `vendor/human/models/`.
- Changed for this feature (3): `avatar.js`, `views/tryon.js`, `views/settings.js`.
- Not confirmed: there is no copy of the last published release in this workspace, so the split was made from file contents and modification times, not a byte comparison. The other 11 files were last modified between 02:04 and 02:39, before this feature started; if the last publish was earlier than that, some of them differ from it too.
- To revert: republish the previous `avatar.js`, `views/tryon.js` and `views/settings.js`. Nothing else loads `likeness.js` or `vendor/`, so those can stay unused or be removed. A face already saved in a user's private profile stays stored and is ignored by the old code; the old delete buttons do not remove it.

## Not verified here

The host's real content security policy, and whether it accepts `.bin` and a 6 MiB file.
