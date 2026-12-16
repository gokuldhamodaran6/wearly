# Wearly app: build contract (read fully before writing code)

Wearly is a digital wardrobe and fashion planner web app. Plain browser JavaScript, no build step, no frameworks, no modules.
Files live in `/home/claude/wardrobe/app/`. `index.html`, `styles.css`, `core.js`, `app.js` are DONE and owned by the lead: read them, never edit them.
Each developer owns exactly ONE file and edits nothing else. If you need something missing from core, work around it inside your own file and mention it in your final report.

## How a view works
```js
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;
  W.views.closet = {            // key = route name (#closet)
    render(root, params) {      // root is an empty <main>; params from W.go(name, params)
      const draw = () => { root.textContent = ''; root.appendChild(W.ui.pageHead('My closet', 'Sub line', [buttons])); /* ... */ };
      draw();
      const off = W.store.on((coll) => { if (coll === 'items' || coll === 'wearlogs') draw(); });
      return off;               // cleanup, called when the user leaves the view
    }
  };
})();
```
Routes: home, closet, add, wear, tryon, planner, stylist, trips, settings. Navigate with `W.go('add', {wishlist:true})`.
Do not redraw the whole view while the user is typing in a field (keep form state in local variables, redraw only lists), or the field loses focus.

## Hard rules
- NO hardcoded sample data, fake users, fake numbers or seeded items. Everything shown comes from the store. Every list needs a useful empty state with a next action.
- Build DOM with `W.ui.h(tag, attrs, ...children)`; strings become text nodes. Never put user/AI/stored text into innerHTML.
- `alert`, `confirm`, `prompt`, downloads, camera APIs and `window.open` are blocked. Use `W.ui.modal`, `W.ui.confirm`, `W.ui.toast`, `W.ui.pickFiles` (file input; on phones it offers the camera).
- Real `<button>`, `<a>`, `<input>` + `<label>`; `aria-label` on icon-only buttons; touch targets >= 44px; text contrast 4.5:1. No emoji. Icons: `W.ui.icon(name)`.
- Must work at 360px wide and at 1440px. Use the classes in styles.css (`card`, `grid cols-auto`, `grid tiles`, `row`, `col`, `btn`, `btn-primary`, `chip`, `field`, `list-row`, `badge`, `badge-warn`, `muted`, `small`, `stat`, `empty`, `bar`, `thumb`, `tile`). Small extra styles: inline `style` objects or one `<style>` element your file appends once to `document.head` with class names prefixed by your view name.
- Brand: trustworthy, premium, calm. Colours only through CSS variables (`var(--brand)`, `--brand-t`, `--ink`, `--muted`, `--line`, `--tile`, `--orange-t`, `--ok`, `--danger`). Plain, friendly sentence-case copy. No marketing fluff.
- Every async action: disable the button and show `W.ui.spinner()` while it runs, catch errors, show a plain message with what to do next.
- AI is optional at run time. `W.ai.ready()` / `W.ai.canSee()` may be false: always give a complete manual path. AI output is untrusted: validate (category must be in `W.CATEGORIES`, ids must exist, hex via `W.ui.safeHex`).
- Finish with `node --check <your file>` and fix every error. Keep your file under about 600 lines.

## Core API (core.js)
- `W.CATEGORIES`, `W.SLOTS`, `W.slotOf(category)` -> 'top'|'bottom'|'layer'|'shoes'|'socks'|'accessory', `W.SEASONS`, `W.OCCASIONS`, `W.noWash(category)`.
- Dates are `'YYYY-MM-DD'` strings: `W.today()`, `W.ymd(Date)`, `W.parseYmd(s)`, `W.daysBetween(a,b)`, `W.fmtDate(s, opts)`. `W.newId()`.
- Store (sync reads from cache, async writes): `W.store.all(coll)`, `.get(coll,id)`, `await .put(coll, doc)` (creates id/createdAt), `await .patch(coll,id,fields)`, `await .remove(coll,id)`, `await .refresh(coll)`, `.on(fn)` -> unsubscribe, `.profile()`, `await .saveProfile(fields)`.
  Private collections (only this user): `items`, `outfits`, `wearlogs`, `goals`, `plans`, `trips`, `profile`. Shared collections (every signed-in person who can open the app can read them): `shares`, `feedback`.
- Model: `W.model.items({wishlist, includeWishlist})`, `.wearCount(id)`, `.lastWorn(id)`, `.idleDays(item)`, `.unworn(days)`, `.costPerWear(item)`, `.laundry(item)` -> 'clean'|'worn'|'wash', `.wearsBeforeWash(item)`, `await .logWear(itemIds, extra)`, `await .markWashed(itemIds)`, `.outfitItems(outfit)`.
- Images: `await W.img.save(file, max)` -> ref string to store; `W.img.url(ref)` -> src; `await W.img.blob(ref)`; `await W.img.resize(file, max)` -> Blob; `await W.img.remove(ref)`.
- AI: `await W.ai.json(prompt, {images:[Blob], tier:'quick'|'default'|'complex'})` -> parsed value; `await W.ai.text(inputOrMessages, {onText, images})` -> string. Memoryless: send instructions + data + exact JSON format each call. Only call on a user click.
- UI: `W.ui.h`, `.icon(name,size)` (home hanger plus check body cal spark users lock cam search trash edit star clock send x back next link target drop rotate download), `.glyph(category,hex)`, `.thumb(item,size,cls)`, `.pageHead(title, sub, [actions])`, `.btn(label, onclick, {primary, icon, cls, disabled, aria})`, `.chip(label, on, onclick)`, `.field(label, inputEl)`, `.empty(text, actionEl)`, `.spinner(label)`, `.toast(msg)`, `.modal({title, body, actions, onClose})` -> `{close, el}`, `await .confirm(title, text, okLabel)` -> bool, `await .pickFiles({multiple, accept})` -> File[], `.money(n)`, `.safeHex(c)`.
- `W.uid` (this user's opaque id), `W.userName`, `W.caps` `{db, assets, ai, vision}`, `W.userApi` (may be null; `await W.userApi.profiles([ids])` -> `{id:{name}}`).

## Data shapes (all docs get `id`, `createdAt`, `updatedAt`)
- item: `{name, category (one of W.CATEGORIES), color (word), colorHex ('#RRGGBB'), pattern, fabric, size, price (number|null), season: [..W.SEASONS], occasion: [..W.OCCASIONS], photo (ref|null), wishlist (bool), link, notes, laundry ('clean'|'worn'|'wash'), wearsSinceWash (int), wearsBeforeWash (int|null), archived (bool)}`
- wearlog: `{date, itemIds: [], outfitId (opt), photo (ref, opt), note}`. Create only with `W.model.logWear`.
- outfit: `{name, itemIds: [], occasion, source ('manual'|'ai'), note}`
- plan: `{date, outfitId (opt), itemIds: [], label, tripId (opt)}`
- goal: `{title, type ('buy'|'try'|'wear'|'other'), month ('YYYY-MM'), target (int), progress (int), done (bool), itemIds: []}`
- trip: `{name, start, end, days: [{date, label, outfitId}], shareId (opt)}`
- profile (single doc, via `W.store.profile()`): `{name, heightCm, measurements: {chest, waist, hips, shoulders, inseam} (cm), bodyPhotos: [ref], skinTone (hex), build ('slim'|'regular'|'broad'), face (object|null, see below), settings: {keepBodyPhotos, friendsCanRate, friendsCanSuggest, hideSensitiveFromSharing, appLock, faceConsent (date the user agreed to store a likeness), ...}}`
- profile.face (the avatar likeness, written only by the My body tab when the user presses Save): `{v: 1, texture (ref from W.img.save: a 512 px picture of the face only, everything outside the face outline greyed out), lm: [1404 integers] (468 face landmarks x (x, y, z) in units of texture size x 10000; z negative towards the camera), skinSampled ('#RRGGBB'), hair ('#RRGGBB'|null), quality: {level ('good'|'low'), eyeSpanPx, yaw, pitch, roll, score}, createdAt (date)}`. Nothing else is kept: not the original photo, not the pose points, not the outline mask. It is sensitive (a face picture plus face geometry): it stays in the private `profile` doc and must NEVER be copied into `shares`, `feedback`, an outfit, a trip or an AI prompt. Every reader validates it (stored data is untrusted). Deleting it means `W.img.remove(face.texture)` and saving `face: null`; "Delete my likeness", "Delete body photos and measurements" (both views) and "Delete everything" all do this, export includes it and import validates it.
- share (shared!): `{ownerId, ownerName, title, kind ('trip'|'outfit'), permission ('view'|'rate'|'suggest'), expires (date|null), active (bool), outfits: [{label, date, items: [{name, category, colorHex, photo}]}]}`. A share is a SNAPSHOT of chosen outfits: never put item ids, prices, measurements or body photos in it.
- feedback (shared): `{shareId, uid, type ('rating'|'suggestion'|'question'), outfitIdx, stars (1-5), text, status ('open'|'accepted'|'dismissed')}`. One rating doc per (shareId, uid, outfitIdx): use id `shareId + '_' + uid + '_' + outfitIdx`.

## Avatar API (avatar.js, owned by the avatar developer; other views only call it)
`const a = W.avatar.mount(containerEl, {profile, items: [item], height: 420, onAngle: fn(deg), focus: 'body'|'head'})` -> `{ setItems(items), setProfile(profile), setAngle(deg), setFocus('body'|'head'), spin(bool), dispose() }`.
Renders a 3D body (three.js r128, global `THREE`) sized from `profile.heightCm`, `profile.measurements`, `profile.build`, `profile.skinTone`, wearing the items (by `W.slotOf(item.category)` and `item.colorHex`). Drag to rotate. If WebGL or THREE is unavailable it draws a 2D SVG figure with the same API. The avatar always has a base layer (shorts and vest), never bare.
Callers must call `dispose()` in their view cleanup.
Likeness: when `profile.face` is valid, the avatar loads `vendor/face-data.js` (28 KB) and the face picture, then replaces the plain head with a head fitted to the landmarks and textured with the picture (seam blended to `profile.skinTone`, hair a plain cap in `face.hair`). Until both have loaded, or if anything fails, it shows the plain head. Callers do nothing extra: pass the profile as before. For an unsaved preview, put `textureUrl` (a `blob:` or `data:image/` URL) on the face object; it wins over `texture`.
- `focus` option / `setFocus('head')` frames the head and shoulders; `'body'` (default) frames the whole figure.
- The container carries `data-avatar="3d"|"2d"` and `data-avatar-face="none"|"loading"|"photo"|"error"`; the `aria-label` gains ", with your face" when the likeness is shown.
- In the 2D SVG fallback the face picture is drawn clipped inside the head oval when the figure faces front.

## Likeness analysis (likeness.js, loaded only by views/tryon.js when the user starts a scan; not in index.html)
Runs fully in the browser with the vendored models in `vendor/` (see `vendor/LICENSES.md`, about 10 MB, fetched by relative URL on first use). No request to any other host, no `W.ai` call.
- `await W.likeness.load(onStep)` -> bool. `await W.likeness.face(fileOrBlob, onStep)` -> `{ok: true, face: {lm, skinSampled, hair, quality}, textureBlob, note}` or `{ok: false, code ('no-face'|'many-faces'|'turned'|'too-small'|'dark'|'unreadable'|'load-failed'|'busy'), message}`. Nothing is saved by the call.
- `await W.likeness.body(fileOrBlob, heightCm, onStep)` -> `{ok: true, measurements: {shoulders, chest, waist, hips, inseam} (cm or null), plusMinus, build, flags: [{code ('perspective'|'pose'|'clothing'|'missing'|'range'), message}]}` or `{ok: false, code, message}`. A field is null when a flag says it cannot be trusted. Results are a draft for the form, never written to the profile directly.
- `onStep(step)` gets `'tools'|'find'|'map'|'build'`. Call `W.likeness.release()` in the view cleanup (the models themselves stay loaded, about 10 MB, until the page is closed: the library cannot free and reload them safely). One analysis at a time; a run that takes over 2 minutes fails with a plain message.
