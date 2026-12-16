# Likeness from photo: independent test report

Tested 2026-12-16 by the independent tester (did not build the feature).
Scope: `likeness.js`, `avatar.js`, `views/tryon.js`, `views/settings.js`, `vendor/`, against `docs/avatar-likeness-spec.md` section 5 and `docs/CONTRACT.md`.

## Verdict: Ready with listed limits

Everything functional, private and safe passed. The limits are about how the likeness looks (section 3) and a few behaviours listed in section 5. None of them loses or leaks data.

## 1. How it was tested

- Headless Chrome through Playwright, software WebGL (SwiftShader), app folder served from localhost.
- Every request not to localhost was aborted and recorded. The cdnjs three.js r128 URL was answered from a local copy.
- Test input: the product owner's own full-length photo (392 x 964 px), and files derived from it kept only under `/tmp/lk/img/`: a head crop enlarged 5x to stand in for a close-up selfie, a two-person composite (close-up and full-length), a 35 % downscale (very small face), a copy rotated 90 degrees, a blank image, and two non-image files.
- No photo, crop, screenshot or anything else derived from the photo was written into the app folder. Screenshots are in `/tmp/lk/shots/` and are not part of this report for that reason.
- Test scripts: `/tmp/lk/t1.js` to `t5.js`. 117 checks, 117 passed after one fix (section 4).

## 2. Results

| # | Area | Result | Evidence |
|---|---|---|---|
| 1 | Network, lazy loading, errors | Pass | During two full scans the only requests that left localhost were the Google Fonts stylesheet (aborted) and the cdnjs three.js URL (served locally). Before the user started a scan there was no request for `likeness.js` or anything under `vendor/`, and `W.likeness` and `Human` did not exist. After the scan started: `likeness.js`, `human.js`, `face-data.js`, blazepose, blazeface and facemesh, all by relative URL; the selfie model loads only for the body estimate. No console error and no page error. The scan also works under the strict CSP of AC2 (no `unsafe-eval`, `connect-src 'self'`). |
| 2 | Consent gate and what is stored | Pass | The consent box starts unticked and Continue is disabled; a forced click does nothing; "Not now" loads nothing. In the preview, before Save: localStorage empty, `W.store.profile().face` undefined, no consent date, sessionStorage, IndexedDB and Cache Storage empty. After Save: `face` has exactly `v, texture, lm, skinSampled, hair, quality, createdAt`; `quality` has exactly `level, eyeSpanPx, yaw, pitch, roll, score`; `lm` is 1404 integers; `settings.faceConsent` is a date. One image is stored, the face only with everything outside the outline grey: 512 x 512 px, about 17 KB with an asset store; 420 x 420 px, about 12 KB when stored inline on the device. No original photo, no full-resolution image, no pose points. |
| 3 | Likeness render | Pass, with quality limits | See section 3. |
| 4 | Gates | Pass | Blank image: "We could not find a face in that photo..." (`no-face`). Non-image files (`.png` with PDF bytes, `.txt`): "We could not open that file as a photo..." (`unreadable`). Two-person composites, close-up and full-length: "Use a photo with only you in it." (`many-faces`). Very small face: "Your face is too small in that photo..." (`too-small`). Photo rotated 90 degrees: `no-face` message. In every case the message is shown in the card, the profile is unchanged, nothing is in storage and the avatar keeps the plain head. A second call while one runs returns `busy`. |
| 5 | Delete, export, import | Pass (one fix) | With a stubbed asset store: "Delete my likeness", "Delete body photos and measurements" in try-on and in settings, and "Delete everything" each set `face` to null and delete the stored picture; both confirm texts name the likeness. Retake saves the new picture then deletes the old one. Cancel on a preview stores nothing. Export contains the face entry (1404 landmarks plus the picture, or its reference in asset mode) and no shares or feedback. Import of that export restores an identical record and the avatar shows the face again. Twelve malformed faces were rejected while the rest of the profile was imported: landmark list one short, holding a string, holding null, not an array; texture as an http URL, `javascript:`, `data:text/html`, a broken `data:image`; bad skin colour, bad hair colour; face as an array, face as a string. Extra fields on an imported face are stripped. The avatar ignores an out-of-range stored face. |
| 6 | Privacy in sharing | Pass | Two users in one stubbed database. User A saved a likeness, shared a trip with "rate and suggest"; user B rated and sent a suggestion. The share document, both feedback documents and every document outside A's private profile were searched for `face`, `lm`, `skinSampled`, `faceConsent`, `quality`, `eyeSpanPx`, the asset id, the texture ref, the first landmark values, a slice of the picture data, the sampled skin colour and `hair`: no match. Share keys are exactly the contract keys. B's app state and page contain nothing of A's face. Face data exists in one place only: `data/users/<A>/lists/profile`. |
| 7 | Regression | Pass (one unrelated failure) | `/tmp/wt/flow.js`: 24 of 24 steps OK at desktop and at 390 px. `/tmp/pm2/local.js`: 76 of 76 at 1440 px; 75 of 76 at 390 px. `/tmp/pm2/shared.js`: 44 of 44 at 1440 px and at 390 px. The one failure is "layout stylist chat 390": the suggestion chips in the stylist view run off the right edge. That is `views/stylist.js`, which this feature does not touch. |
| 8 | 2D fallback | Pass | With the three.js request aborted: `data-avatar="2d"`, the scan completes, `data-avatar-face="photo"`, one SVG image clipped inside the head oval, no eye dots; turned to the back the image is removed; Save works; no errors. |
| 9 | Time and memory | Pass | First scan through the UI, including loading about 8 MB of tools from localhost: 4.3 s (full-length), 5.5 s (close-up). Repeat scans: 2.1 to 2.5 s. Body estimate: 1.5 s. Without WebGL for inference (plain JavaScript backend): 6.9 s. JS heap: 5.2 MB on page load, 29.6 MB once the tools are loaded, 29.9 MB after three more scans, 30.1 MB after six. No growth per scan. Graphics memory could not be measured. |
| 10 | Layout | Pass | My body tab at 390 x 844 and 1440 x 900 in five states (idle, consent, choose photo, preview, saved): no horizontal overflow, no control off screen, no clipped text, every control 44 px or taller, no unnamed icon button. |
| - | Extra acceptance criteria | Pass | AC3 (result shape), AC10 (body estimate on the owner's photo: flags perspective, pose and clothing; inseam, waist and chest left empty; shoulders 39, hips 99), AC11 (falls back to the JavaScript backend), AC13 (`node --check` passes on all four files; vendor checksums and sizes match `vendor/LICENSES.md`; `vendor/` is 10.6 MB; 34 files in the app; `human.js` has no `eval` or `new Function`). |

## 3. How the likeness looks

I looked at front, three-quarter, side, back and the two opposite angles, at head focus and whole figure, for both inputs.

**Geometry.** The head is closed. No holes, no inverted or missing triangles, no gap between face and shell, neck or ears at any angle. The chin comes to a faceted point from the front and the jaw underside shows flat facets from the side.

**Texture placement.** Eyes, nose, mouth, moustache and beard sit on the right geometry. The picture is not mirrored and not offset. The nose tip, lips and eye sockets line up with the relief at three-quarter view.

**Seam.** No hard line. The photo fades into flat skin tone before the outline. What does show is a tone difference: the face area is a mottled darker brown, the surrounding forehead, cheeks, ears and neck are a flat bright colour. It reads as a face patch on a mannequin rather than one skin.

**Skin colour.** The owner's photo was taken in warm light beside a red wall. The sampled tone is `#E1853D`, a saturated orange, and the whole body takes it. This is the first thing the eye notices. Changing the skin tone input works: the face follows the new tone and the result looks much more natural. A user who does not change it gets an orange avatar.

**Hair.** A smooth dark cap. From the front it is a thin band above a tall, bare forehead, because the face picture stops at the top of the forehead and the real fringe is cut off. The person in the photo has thick hair swept up; the avatar looks close-cropped with a receding hairline. At three-quarter and side views the hairline is a zigzag of straight edges with a sharp corner at the temple. The back is a plain dark dome.

**Sharpness.** The face is soft. In the full-length photo the eyes are 48 px apart, so the texture is roughly a 4x enlargement. Glasses are painted flat on the face. The lower beard fades out at the chin.

**Side view.** The profile is a generic face with the photo stretched along the cheek. It is not the person.

**Close-up versus full-length.** The simulated close-up is graded "good" (240 px between the eyes) and the full-length "low" (48 px, with the soft-face warning shown). They render almost the same, which is expected: the close-up is an enlargement of the same pixels, so it carries no extra detail. Its sampled skin tone was slightly less saturated (`#D3894C`). A real selfie should be clearly sharper, but that was not tested.

**Plain judgement.** From the front and at three-quarter view it is recognisably this person: face shape, glasses, moustache, smile. It looks like a low-resolution photo of a face mapped onto a simple mannequin head. It is far from the game-quality likeness the product owner described, and the app says so in its own text ("a likeness made from one photo, not a 3D scan"). Nothing here is a defect against the spec; it is the ceiling the spec predicted.

## 4. What I fixed

One defect, in `views/settings.js` (import), `node --check` passes:

- **Before:** with pictures kept in the asset store, the export holds only a reference to the face picture. Deleting the likeness and then importing that export brought back the 1404 landmarks with a reference to a picture that no longer exists. The avatar showed the plain head while the card said "Your avatar has your face", and face geometry was stored with no visible use.
- **After:** before import, the face picture is loaded once. If it does not load, the likeness is left out, the rest of the profile is imported, and the confirm dialog says "Your face likeness is left out because its picture is no longer stored. You can build it again in My body." This also covers importing into another account and a broken `data:image` value.

`likeness.js`, `avatar.js` and `views/tryon.js` were not changed.

## 5. Limits to accept before deploying

1. **Look.** As section 3: soft face, generic hair cap with a bare forehead, generic sides and back, lighting baked in. Expectation against a sports-game likeness will not be met.
2. **Orange skin from warm light.** The sampled tone is applied to the whole body automatically. The card tells the user to adjust it, but the first impression is wrong for a photo like the owner's.
3. **Backup of the face in asset mode.** An export restores the likeness only while the picture is still stored in the same account. After a delete it cannot be restored from the export (now handled cleanly, see section 4).
4. **Try-on "Delete body photos and measurements" keeps the skin tone**, as its confirm text says. That tone may be the one sampled from the face photo. The settings version resets it.
5. **Consent date stays after delete.** `settings.faceConsent` is kept when the likeness is deleted, so the consent dialog is not shown again for a later rebuild. It is removed by "Delete everything".
6. **Models stay in memory** (about 25 MB of JS heap) until the page is closed, as the contract states.
7. **Sideways photo.** A photo whose pixels are rotated gets the "no face" message rather than a hint to rotate it.
8. **Stylist chips at 390 px** overflow (pre-existing, other view).
9. **Legal.** A face picture plus face geometry is treated as biometric data in several places. The spec asks for legal advice before public release; that is outside testing.

## 6. What could not be tested

- A real close-up selfie, and photos of other people: other skin tones, ages, beards, head coverings, make-up, no glasses. One person's one photo was the only input.
- Real phones: speed, memory, WebGL context limits, iOS Safari, Android Chrome, the phone camera and file picker, EXIF rotation of real phone photos, HEIC files.
- A real GPU. Rendering and timings are from software WebGL.
- Graphics and tensor memory (only JS heap is measurable from the page).
- The real host: its CSP, whether the publisher accepts `.bin` files and the 6.3 MB file, the real asset store and `/_blob/` URLs (a stub was used), and first-load time for about 10 MB on a mobile connection.
- Whether people judge the avatar to look like them. That needs human review with several users.
- Chrome itself tried to reach `accounts.google.com` and `redirector.gvt1.com` from the test machine. These are the browser's own background calls, not page requests; the page-level log shows none.
