# Wearly: status and risks (independent review)

Reviewed 2026-12-16 by reading every file in `app/` and by one headless Chrome run (Playwright, 390x844 and 1440x900, local mode: no `window.claude`, localStorage, no AI). "Run" means reproduced in that run; "Code" means read in the source and not executed, because it needs the shared database, the asset store or the AI.

## High

| # | Where | What goes wrong for the user | One-line fix | Evidence |
|---|---|---|---|---|
| H1 | `core.js:45` `W.store.put`, `core.js:52` `W.store.remove` | A failed server save keeps the doc in the cache and returns it as saved; a failed delete is swallowed. Every view then shows its success toast ("Saved", "Item deleted", "Share deleted", "Stopped. Friends can no longer see it."). The change is gone, or the share is still live, after reload. | Roll the cache back and rethrow in `put`/`remove`, so the callers' existing `catch` blocks run. | Code |
| H2 | `core.js:30` `lsWrite` | In local mode a full localStorage is ignored: the item appears in the closet, no message is shown, and it is gone after reload. Photos are stored inline as data URLs here, so the quota is reached after a few hundred items. | Let `lsWrite` throw, and have `put` roll back and say "Storage is full. Export your data or remove photos." | Run: item in cache, not in localStorage, zero toasts |
| H3 | `core.js:61-62` `refresh`, `core.js:67-68` `profile`/`saveProfile`, `core.js:195-197` `boot` | If a list fails to load at start (error or the 10 s timeout) it becomes an empty list with no warning: the user sees "Your closet is empty". Any profile write after that (a privacy switch, wash day, name) saves a profile built from blank defaults over the real one, wiping measurements, body-photo references and settings. If `claude.use('db')` itself times out (8 s) the app silently switches to device-only storage; on a phone nothing says so outside Privacy and Friends. | Track load failure per list; show a blocking "Could not load your wardrobe. Retry" screen and refuse writes to lists that did not load. | Code |
| H4 | `trips.js:10`, `trips.js:357`, `trips.js:315`, `settings.js:236-250`, `core.js:202` | Expiry and "Stop sharing" only hide a share in the viewer's list. The document, with outfit names, dates and photos, stays in the shared collection and every client downloads all of it at start (`refresh('shares')`). The copy says "Friends will no longer be able to open them" and "Friends can no longer see it". Expired shares are never removed. | On stop or expiry save the share with `outfits: []` (or delete it), and clear the owner's expired shares at start. | Code |
| H5 | `core.js:29-30`, `core.js:60` | Two tabs in local mode: each tab writes its whole cached list, so the second tab's save deletes what the first tab added. A list that fails to parse is read as empty and the next save overwrites it. | Re-read the list from localStorage before each write and listen for the `storage` event; on a parse error keep the raw text under a backup key and warn. | Run: after one save in each tab only "From tab B" was stored; a damaged list showed "Welcome to Wearly" and was overwritten |

## Medium

| # | Where | What goes wrong for the user | One-line fix | Evidence |
|---|---|---|---|---|
| M1 | `add.js:380-385` (cleanup) | Leaving Add (any nav link) discards every unsaved draft, typed details and chosen photos, with no question. | Keep drafts in a module-level list, or confirm before leaving when drafts exist. | Run: no dialog, 0 drafts on return, 0 items saved |
| M2 | `settings.js:280-294` `deleteEverything` | Offline, "Delete everything" reports "Everything has been deleted": the deletes fail silently (H1), the re-read also fails and leaves the emptied cache, so the leftover count is 0. Server data is intact. Feedback left by other people on my shares is not counted either. | Make `refresh` report failure and show "Could not confirm the delete" unless every re-read succeeded. | Code |
| M3 | `wear.js:193` `pickPhoto` vs `settings.js:188` | Choosing an outfit photo sends it to the AI at once. Privacy and data says photos go to Claude "only when you press an AI button". The photo usually shows the user's body. | Do not call `recognise()` on pick; show a "Find my items in this photo" button. | Code (AI absent in the run) |
| M4 | `index.html:17`, `tryon.js:274`, `tryon.js:354`, `home.js:75` | "PRIVATE VAULT", "Only you can see this", "kept in your private vault": the client does no encryption and has no lock (`appLock` from the contract is not implemented anywhere). Privacy rests only on database rules that are not in this folder; in local mode anyone using the same browser profile can read measurements and body photos. | Reword to "Saved to your account" / "Saved in this browser, not protected by a password", or build the lock. | Code and run (text present, no lock control) |
| M5 | `trips.js:71` `snapshot` | A photo stored as a file is shared by reference (`asset:<id>`), full size, not as a copy. Deleting the item or its photo (`closet.js:276`, `closet.js:326`) breaks the picture in the friend's view, and friends only see it at all if the asset store lets other users read the owner's files. | Always store the 240 px inline copy made by `shrink()` in the share. | Code |
| M6 | `trips.js:189`, `trips.js:209` | The share also contains the trip title, each day's label and each date (when the user is away). The share dialog lists only "item names, categories, colours and photos", and says "friends" although every signed-in person who can open the app reads it. | Add titles, labels and dates to the list in the dialog and say who can read it; offer "share without dates". | Code |
| M7 | `trips.js:305`, `trips.js:334`, `trips.js:347` | Rating and suggestion rights are checked only in the sender's screen. The owner's list shows any feedback doc for the share, whatever its permission or state, and trusts the `uid` written in it, so a view-only or stopped share can still collect text under another person's name. | In `byMe`, drop feedback when the share is view-only, stopped or expired, and enforce `uid == signed-in user` in the database rules. | Code |
| M8 | `index.html:24` | three.js loads from cdnjs with no `integrity` attribute; that script runs with full access to the wardrobe, measurements and photos. Google Fonts is also requested on every load. | Add `integrity` and `crossorigin`, or serve three.js and the fonts from the app folder. | Run: `integrity=none` |
| M9 | `planner.js:140`, `planner.js:155` | "Plan it" from Try-on with a wishlist piece: the day dialog says "2 items chosen" but lists only the owned one, so the wishlist piece cannot be seen or unticked and is saved into the plan. Archived ids pass the same way. | Filter the pre-selection through the picker's pool (`W.model.items()`), or show wishlist pieces with a label. | Run |
| M10 | `closet.js:325-327` | "Remove photo" in Edit item deletes the stored photo at once, with no confirmation and no undo, even if the user then presses Cancel. | Confirm first, or delete the file only on "Save changes". | Code |

## Low

| # | Where | What goes wrong for the user | One-line fix | Evidence |
|---|---|---|---|---|
| L1 | `app.js:10-12`, `core.js:188` | On a phone, Try-on, Planner, Friends and Privacy have no highlighted tab; "More" is not marked as current. | Set `aria-current="page"` on the More button for those four routes. | Run: no current tab on all four |
| L2 | `home.js:181-182` | Wear goals on Home read the stored `progress`/`done`, which only the planner updates. After logging or deleting a wear, Home shows the old number until the planner is opened. | Compute wear-goal progress from the wear log in Home, as `planner.js` `goalState` does. | Code |
| L3 | `stylist.js:187` | "Nothing is made up." The AI's reply and "why" text are shown as written (only item ids are checked). | Change to "Outfits only use items from your closet. The advice text is AI-written and can be wrong." | Code |
| L4 | `stylist.js:163`, `stylist.js:288` | Rule-based outfits are saved with `source: 'ai'` and later labelled "AI idea". | Save them with `source: 'rules'` and label "Rule-based". | Code |
| L5 | `settings.js:214` | Import placeholder refers to a "Copy all my data" button; the button is "Export my data". | Use the real button name. | Run |
| L6 | `tryon.js:381` | "Scan from photos" produces five AI-estimated numbers; the figure is a parametric mannequin and is not built from the photo. The heading suggests a body scan. | Rename to "Estimate measurements from photos". | Code |
| L7 | `wear.js:419`, `wear.js:433` | The 14-day strip has `role="list"` on the scroller but the `listitem` cells sit inside an unlabelled `div`, so screen readers do not announce a list. | Put `role="list"` on `.wear-strip` itself. | Code |
| L8 | `core.js:161` `toast` | Failure messages are toasts that disappear after 3.2 s; a user looking elsewhere never sees that a save failed. | Keep error toasts until dismissed. | Code |
| L9 | `home.js:118` | "Wore this" on today's plan sends item ids but not `plan.outfitId`, so the wear log loses the outfit link. | Pass `outfitId: plan.outfitId`. | Code |
| L10 | `core.js:175` `pickFiles` | In browsers without the file input `cancel` event, cancelling the picker never resolves: "Choose photos" stays disabled until the view is reopened (`add.js:151-154`). | Also resolve on window `focus` after a short delay. | Code |

## Run record

- Server: `python3 -m http.server 8231`, started and stopped by the test script.
- All nine routes rendered at both sizes with an empty store: no page errors, no "This screen hit a problem", no horizontal overflow, no control under 44 px high, no unlabelled input, no unnamed button. Modal close button measured 44x44.
- Only console errors: the two blocked external requests (cdnjs three.js, Google Fonts). `THREE` was undefined, so only the 2D avatar was exercised.
- Phone tab bar: Home, Closet, Add, Wear log, Stylist plus a "More" button, all on screen at 390 px. More opens a dialog with Try-on, Planner, Friends and Privacy; each link navigates and closes it; Escape closes it and returns focus to More.
- No `innerHTML`, `insertAdjacentHTML` or `outerHTML` anywhere in the code; feedback text, names and AI text are inserted as text nodes. Shop links are limited to http(s).
- `W.go` parameters: every parameter a sender passes is read by its receiver, except L9 and the wishlist case in M9.

## Not checked

- Anything with the real shared database: access rules for private lists, `shares`, `feedback` and assets (H4, M4, M5, M7 depend on them), and whether one user can change or delete another user's feedback.
- AI paths (auto-fill, outfit photo matching, body estimate, stylist chat) and the asset store: absent in local mode.
- The WebGL avatar: three.js was blocked.
- Screen readers, real phones, colour contrast and 360 px width were not tested in this pass.
