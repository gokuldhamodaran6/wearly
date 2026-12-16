# Wearly acceptance criteria B: stylist, planner, trips, settings, home

Author: business analyst 2. Source: product owner requirements, `docs/CONTRACT.md`, `core.js`.
Scope: views `stylist`, `planner` (planner, goals, wishlist), `trips` (trips, sharing, friend feedback), `settings` (privacy and data), `home`.
P1 = must pass before release. P2 = should pass. "Owner" = the signed-in person whose wardrobe it is. "Friend" = any other signed-in person.
Each criterion is one line and can be checked by hand or with a script against the store (`W.store.all(...)`).

## Stylist

1. [P1] Given 3 or more clean items covering a top and a bottom, when the owner taps "Suggest outfits" with AI ready, then at least one outfit is shown and every item in it exists in `W.model.items()`.
2. [P1] Given an AI reply that contains an unknown item id, a wishlist id the owner did not ask for, or an archived item, when the reply is processed, then that item is dropped and no outfit with fewer than 2 valid items is shown.
3. [P1] Given `W.ai.ready()` is false, when the stylist opens, then the AI controls are replaced by a plain line saying the stylist is unavailable right now and the manual builder is fully usable.
4. [P1] Given the AI call throws or times out, when the owner is waiting, then the spinner stops, the button is enabled again and a message says what happened and offers "Try again" and "Build it myself".
5. [P1] Given an empty wardrobe, when the stylist opens, then no outfit and no AI button is shown, only an empty state with an "Add your first item" action that goes to `add`.
6. [P1] Given the manual builder, when the owner picks items and saves, then one `outfits` doc is created with `source: 'manual'`, the chosen `itemIds` and a name, and it appears in saved outfits without a reload.
7. [P1] Given an AI suggestion, when the owner taps "Save", then one `outfits` doc is created with `source: 'ai'`; nothing is saved until that tap.
8. [P1] Given the stylist is open, when no button has been pressed, then no AI call has been made (AI runs only on a user click).
9. [P2] Given an occasion or season chip is selected, when outfits are suggested, then every suggested item either matches that tag or has no tag of that kind, and the chosen filter is shown above the results.
10. [P2] Given an item whose laundry state is `wash`, when outfits are suggested for today, then that item is left out or clearly labelled "In the laundry".
11. [P2] Given a saved outfit, when the owner taps "Wear today", then `W.model.logWear` is called once with its item ids and a toast confirms it.
12. [P2] Given a suggestion, when the owner asks "Why this?", then a short reason is shown as text (never inserted as HTML) and it refers only to items in that outfit.
13. [P2] Given a saved outfit whose item was later deleted, when saved outfits are listed, then the outfit still renders with the remaining items and a note that one item is no longer in the closet.

## Planner, goals and wishlist

14. [P1] Given the planner, when it opens, then the current week or month is shown with today marked by text or shape as well as colour.
15. [P1] Given a day, when the owner assigns a saved outfit or picks items, then one `plans` doc exists for it with `date` in `YYYY-MM-DD` and the outfit shows on that day after a reload.
16. [P1] Given a planned day, when the owner removes the plan and confirms, then the `plans` doc is deleted and the day shows its empty state.
17. [P1] Given no plans, goals or wishlist items, when each section opens, then each shows its own empty state with one next action (plan a day, add a goal, add a wish).
18. [P1] Given the goal form, when the owner saves a goal with a title, a type (buy, try, wear, other) and a month, then one `goals` doc exists with `progress: 0` and `done: false`.
19. [P1] Given the goal form with an empty title or a target below 1, when the owner saves, then nothing is written and the field shows an inline message.
20. [P1] Given a goal for a future month such as "Try the linen outfit next month", when goals are listed, then it is grouped under that month and is not shown as overdue.
21. [P1] Given a goal, when the owner marks progress up to the target, then `done` becomes true, the progress bar reads complete, and "Undo" restores the previous state.
22. [P1] Given the wishlist, when the owner adds a thing to buy, then an `items` doc is saved with `wishlist: true` and it does not appear in the closet count, stylist suggestions for today, or wear logging.
23. [P1] Given a wishlist item, when the owner taps "Test with my wardrobe", then it can be combined with owned items in a trial outfit and the wishlist item is labelled "Not owned yet".
24. [P1] Given a wishlist item, when the owner taps "I bought it" and confirms, then `wishlist` becomes false, the item appears in the closet, and a linked buy goal moves forward by one.
25. [P2] Given a buy goal, when the owner links wishlist items to it, then `itemIds` holds those ids and the goal card shows their thumbnails.
26. [P2] Given a goal whose month has passed and is not done, when goals are listed, then it is labelled "Past" with "Move to this month" and "Remove" actions; it is never deleted silently.
27. [P2] Given a planned outfit that contains an item now in the laundry, when the day is shown, then a `badge-warn` note names the item.
28. [P2] Given a wishlist item with a price, when the wishlist is listed, then the price is formatted with `W.ui.money`, and the total is the sum of stored prices only (items without a price are counted as "no price").
29. [P2] Given the owner is typing in a goal or wishlist field, when the store changes, then the field keeps focus and its text.

## Trips, sharing and friend feedback

30. [P1] Given the trip form, when the owner saves a name with a start and an end date, then a `trips` doc is created with one `days` entry per date in the range; an end before the start is rejected inline.
31. [P1] Given a trip, when the owner assigns an outfit to a day, then that day's `outfitId` is saved and the outfit shows on the day and in the planner for that date.
32. [P1] Given no trips, when the trips view opens, then an empty state with "Plan a trip" is shown and nothing is listed under "Shared with me" unless a real share exists.
33. [P1] Given a trip with at least one outfit, when the owner taps "Share", then a preview lists exactly what friends will see before anything is written to `shares`.
34. [P1] Given a share is created, when the `shares` doc is inspected, then its keys are only `id, createdAt, updatedAt, ownerId, ownerName, title, kind, permission, expires, active, outfits`, and each outfit item has only `name, category, colorHex, photo`.
35. [P1] Given any share document, when it is searched as JSON, then it contains no item id, price, size, link, notes, measurements, height, skin tone, body photo ref, wear history or laundry state.
36. [P1] Given `hideSensitiveFromSharing` is on, when a share is built, then items in Innerwear, Nightwear and Swimwear are left out of the snapshot and the preview says how many were left out.
37. [P1] Given a share, when the owner edits the closet, a trip or a price afterwards, then the share is unchanged until the owner taps "Update share".
38. [P1] Given a share with `permission: 'view'`, when a friend opens it, then no rating or suggestion control is rendered and no `feedback` doc can be created from the screen.
39. [P1] Given `permission: 'rate'`, when a friend rates an outfit 1 to 5, then one `feedback` doc exists with id `shareId_uid_outfitIdx`; rating again replaces it and never adds a second one.
40. [P1] Given `permission: 'rate'`, when a friend looks for a suggestion box, then none is shown; given `permission: 'suggest'`, then both rating and a text suggestion are available.
41. [P1] Given a share whose `expires` date is before today, when a friend opens it, then the outfits are not rendered, a line says the share has ended, and no feedback can be sent.
42. [P1] Given the owner taps "Stop sharing" and confirms, when a friend refreshes, then the share is gone from their list (`active: false` or deleted) and the owner's trip no longer shows it as shared.
43. [P1] Given the owner turns `friendsCanRate` or `friendsCanSuggest` off in settings, when a share is created or opened, then the matching permission cannot be chosen or used, whatever the share doc says.
44. [P1] Given feedback on the owner's share, when the owner opens the trip, then each outfit shows its average stars with the number of ratings, and each suggestion with "Accept" and "Dismiss" that set `status`.
45. [P1] Given a friend views a share, when the feedback area renders, then the friend sees only their own rating and suggestions, never other friends' text.
46. [P1] Given `W.caps.db` is false (this device only), when the owner taps "Share", then sharing is explained as unavailable in this mode and no share is written.
47. [P2] Given the owner taps "Ask friends", when a question is saved, then it is shown on the share and friends with `suggest` permission can answer it; friends without it see the question read-only.
48. [P2] Given friend text is shown anywhere, when it contains markup such as `<img onerror>`, then it is displayed as plain characters and capped at a stated length (for example 500).
49. [P2] Given a share with no feedback yet, when the owner opens it, then it says "No ratings yet" and shows no zero average or invented numbers.
50. [P2] Given a share with an expiry, when the owner views it, then the remaining days are shown and "Extend" and "Stop sharing" are one tap away.

## Settings: privacy and data

51. [P1] Given settings, when the privacy section opens, then switches for `friendsCanRate`, `friendsCanSuggest`, `hideSensitiveFromSharing` and `keepBodyPhotos` are labelled, default to the most private choice, and persist after reload.
52. [P1] Given settings, when "What is shared" opens, then it lists every active share with title, permission, expiry and a "Stop sharing" action, or says nothing is shared.
53. [P1] Given `keepBodyPhotos` is turned off, when the owner confirms, then every ref in `profile.bodyPhotos` is removed with `W.img.remove` and the list is saved empty.
54. [P1] Given "Delete everything", when the owner taps it, then a confirm names what will go (items, photos, outfits, wear history, goals, plans, trips, body model, shares, feedback I gave) and needs a second explicit step.
55. [P1] Given delete everything is confirmed, when it finishes, then all private collections are empty, the owner's `shares` and their own `feedback` docs are gone, stored images are removed, and home shows the first-run state.
56. [P1] Given delete everything fails part way (offline), when it stops, then the owner is told what could not be deleted and can retry; the app never reports success while docs remain after `refresh`.
57. [P2] Given "Export my data", when the owner taps it, then the data is shown as copyable text in a modal (downloads are blocked) and contains only the owner's own records.

## Home dashboard

58. [P1] Given a wardrobe with data, when home opens, then item count, items in the laundry, unworn items, today's plan, active goals and active shares each equal the value computed from the store, and each links to its view.
59. [P1] Given an empty wardrobe, when home opens, then no statistic shows a made-up or misleading number, and a short welcome offers "Add your first item" as the primary action.

## Every view above

60. [P1] Given a 360px wide screen or keyboard-only use, when any view above is used, then there is no horizontal scroll, targets are at least 44px, every action is reachable by Tab and triggered by Enter or Space with a visible focus ring, modals close on Esc and return focus to the control that opened them.

## Brand checklist

Tone of copy
- Plain, friendly sentence case. Short sentences. Say what a button does ("Stop sharing", not "Manage access").
- Speak to one person as an equal. Suits a 19-year-old and a 55-year-old alike: no slang, no baby talk, no lecture.
- Errors say what happened and what to do next. Never blame the person.
- Stylist output is offered as a suggestion ("Try this"), never as a verdict on the person's body or taste.

Colour use
- Colours only through CSS variables. `--brand` (deep blue) is for the primary action and the active state, one primary button per screen.
- `--spark` (lime) is an accent on dark surfaces only, never as text on white. `--danger` only for destructive actions, `--orange-t` only for warnings, `--ok` only for done.
- Text contrast at least 4.5:1. State is never shown by colour alone (add a label, icon or shape).
- Calm surfaces: white cards on `--bg`, generous spacing, garment photos carry the colour.

Trust signals (use only if true in the shipped build)
- "Your wardrobe, photos and body model are visible only to you until you share an outfit."
- "A share is a snapshot of the outfits you pick. It never includes prices, sizes, measurements or body photos."
- "You can stop a share at any time."
- "The stylist only runs when you press the button, and it sees item names, categories and colours from your wardrobe."
- "Delete everything removes your wardrobe from Wearly." Show this only once criterion 55 and 56 pass.
- Show the real mode: "Saved to your account" when `W.caps.db` is true, "Saved on this device only" when false.

Things to avoid
- Sample data, fake friends, fake ratings, invented statistics or counts.
- Words such as "secure", "encrypted", "bank-grade", "military-grade", "100% private", "guaranteed", "verified" or any certification badge: nothing in the build supports them.
- Calling `appLock` a security feature; if shown, describe it as a screen that hides the app on this device.
- Saying a link is "only for your friends": the `shares` and `feedback` collections can be read by any signed-in person who can open the app.
- Emoji, exclamation marks, urgency ("Hurry", "Don't miss"), streak pressure, shopping pushes, body-shaming or "flattering your figure" language.
- Marketing fluff ("revolutionary", "AI-powered magic"), dark patterns, pre-ticked sharing, hiding "Stop sharing" or "Delete everything" behind more than two taps.

## Risks found in core.js that affect these criteria (for the lead; no code changed)

- `shares` and `feedback` are readable by every signed-in person. Expiry, `active` and permission are enforced only in the view, so criteria 38 to 43 are screen-level guarantees, not data-level ones. Copy must not promise more.
- `W.store.remove` swallows server errors and `W.store.put` updates the cache even when the save fails. Criteria 55 and 56 need a `refresh` and a recount after deletion to be truthful.
- Whether an owner may delete a friend's `feedback` doc depends on database rules not visible here. If not, "delete everything" must say that friends' comments on ended shares may remain.
- `W.ui.modal` closes on Esc but does not trap focus or return it to the opener. Criterion 60 will fail in part unless views handle focus themselves.
- A share's item `photo` is copied by reference. If the owner deletes that photo, the share shows the drawn garment instead; deleting an item should offer to update or stop shares that use it.
