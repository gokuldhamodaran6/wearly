# PM1 notes: bugs found outside my six files (not fixed by me)

Found while running home, closet, add, wear, try-on and the avatar together in headless Chrome at 1440x900, 390x844 and 360x780.

## core.js
- `W.ui.modal`: the Close button is `btn btn-icon btn-sm`, so it renders 44x36. Touch targets must be at least 44px high. Dropping `btn-sm` fixes it for every modal in the app.
- `.btn-sm` in styles.css is 36px high. Any view that uses it on a phone breaks the 44px rule. I replaced it with 44px classes in home.js and wear.js; other views should be checked.
- `W.go(name, params)` to the route that is already open re-renders, but clicking the nav link of the open route does nothing (no hashchange). Example: after saving in Add, the "Add" nav link does not reset the screen. Low priority.
- Toasts stack over content and the phone tab bar for 3.2 s each; three saves in a row cover about 200px of the screen at 360px wide.
- `W.img.save` without the assets capability stores a 420px inline copy (fine for A29, which only caps the size at 900px), so local-mode photos look soft in the closet detail view.

## views/stylist.js (owned by tester 2)
- Line 91 uses `W.model.unworn(60)` for the "not worn for a long time" list. Home and closet now read `profile.settings.unwornDays` (default 90, clamped 30 to 365, same as settings.js). Stylist should use the same value or the three screens disagree.

## Contract / acceptance notes
- `docs/acceptance-A.md` "Notes for the lead" says `W.store.remove('items')` does not cascade. core.js now does cascade (and deletes logs, outfits and plans left empty). The closet delete confirmation was rewritten to say so and to give the counts (A14).
- Avatar API gained one optional field: `W.avatar.mount(el, { ..., onAngle(deg) })`, called when the user turns the model by drag or arrow keys. Existing callers are unaffected.
- wear.js now honours `params.date` (the planner sends it) and ignores item ids that are archived, wishlist or deleted.
