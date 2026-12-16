# Wearly acceptance criteria, set A: closet, add, wear, try-on, avatar

Author: business analyst 1. Source: product owner requirements, `docs/CONTRACT.md`, `core.js`.
Format: `ID [priority] Given ... When ... Then ...`. P1 = must pass before release, P2 = should pass.
"Wardrobe item" means an item that is not on the wishlist and not archived (`W.model.items()`).
Laundry states come from `W.model.laundry(item)`: clean, worn (can wear again), wash (in the basket).

## Closet (#closet)

1. A01 [P1] Given no items are stored, When I open the closet, Then I see an empty state that explains the closet is empty and a button that opens the add view, with no sample items or invented numbers.
2. A02 [P1] Given I own wardrobe items, When I open the closet, Then the total piece count shown equals `W.model.items().length` and excludes wishlist and archived items.
3. A03 [P1] Given items in several categories, When I open the closet, Then I can see a count per category and each count matches the number of items in that category.
4. A04 [P1] Given items exist, When I select a category filter, Then only items of that category are listed and the visible count updates to match.
5. A05 [P1] Given items exist, When I type in the search field, Then the list narrows to items whose name, colour or category contains the text, and the field keeps focus while I type.
6. A06 [P1] Given a filter or search matches nothing, When the list is empty, Then I see a "nothing matches" message with a control that clears the filter, not the empty-wardrobe message.
7. A07 [P1] Given an item has a photo, When it is listed, Then its photo is shown; Given it has none, Then a drawn garment in the item's colour is shown instead.
8. A08 [P1] Given items with different wear histories, When I choose the "not worn lately" filter with a day threshold, Then the list equals `W.model.unworn(days)`, longest idle first, each row showing days idle.
9. A09 [P1] Given an item that has never been logged as worn, When it is shown, Then it reads "never worn" and its idle days are counted from the day it was added.
10. A10 [P1] Given an item, When I open its detail, Then I see name, category, colour, size, season, occasion, wear count, last worn date and laundry state, all matching the store.
11. A11 [P1] Given an item detail, When I edit a field and save, Then the change is stored, the list reflects it without a page reload, and a confirmation message appears.
12. A12 [P1] Given an item with laundry state "wash", When it is listed in the closet, Then it carries a visible "in the wash" badge that does not rely on colour alone.
13. A13 [P1] Given an item, When I choose delete, Then an in-page confirmation names the item and nothing is removed until I confirm; cancelling or pressing Escape leaves it untouched.
14. A14 [P1] Given an item that appears in wear logs and saved outfits, When I confirm delete, Then the confirmation tells me how many logs and outfits include it before I confirm.
15. A15 [P1] Given such an item has been deleted, When I open the wear log, outfits or try-on, Then no screen errors, the missing piece is omitted or shown as "removed item", and other pieces in the same log or outfit still show.
16. A16 [P2] Given an item with a stored photo is deleted, When the delete completes, Then its photo is also removed from storage (`W.img.remove`).
17. A17 [P2] Given an item with a price and at least one wear, When I open its detail, Then cost per wear is shown and equals price divided by wear count; with no price or no wears, the figure is omitted rather than shown as zero.
18. A18 [P2] Given the wardrobe has items, When I open the closet, Then I can sort by newest, most worn and longest idle.

## Add (#add)

19. A19 [P1] Given the add view, When I choose to add photos, Then a file picker opens that accepts images and, on a phone, offers the camera; no direct camera API is used.
20. A20 [P1] Given I pick several images at once, When they load, Then each becomes its own draft item with its own preview and fields, and I can remove any draft before saving.
21. A21 [P1] Given I pick a file that is not a readable image (for example a PDF or a corrupt file), When it is processed, Then I see a plain message that the file is not an image the app can read, no item is created for it, and the other files continue.
22. A22 [P1] Given AI with vision is available, When I ask the app to fill in details from a photo, Then name, category, colour and other fields are suggested as editable values and nothing is saved until I press save.
23. A23 [P1] Given AI returns a category outside `W.CATEGORIES` or an invalid colour code, When the suggestion is applied, Then the category falls back to a valid choice for me to confirm and the colour passes through `W.ui.safeHex`.
24. A24 [P1] Given AI is unavailable (`W.ai.ready()` or `W.ai.canSee()` is false), When I open the add view, Then the AI action is hidden or explained as unavailable and I can complete and save an item entirely by hand.
25. A25 [P1] Given the AI call fails or times out, When the error returns, Then the button is re-enabled, a plain message says details could not be read and to fill them in by hand, and my photo and typed values are kept.
26. A26 [P1] Given the category field, When I open it, Then every entry in `W.CATEGORIES` is offered, including traditional, gym wear, swimwear, socks, shoes, and shawls and scarves.
27. A27 [P1] Given a draft with no name or no category, When I press save, Then it is not saved and the missing field is identified in text next to that field.
28. A28 [P1] Given a valid draft, When I press save, Then the button is disabled with a spinner while saving, the item appears in the closet with laundry state "clean" and wear count 0, and the total count rises by one.
29. A29 [P1] Given an item is saved with a photo, When I view it later, Then the stored photo is a downscaled copy (longest side at most 900px), not the original full-size file.
30. A30 [P2] Given I want to add an item without a photo, When I fill in the fields and save, Then the item is created and shown with the drawn garment in its colour.
31. A31 [P2] Given I am typing in any add-view field, When AI results or other drafts update, Then the field I am typing in does not lose focus or its text.
32. A32 [P2] Given I picked a colour by hand, When I save, Then both a colour word and a valid `#RRGGBB` value are stored so the avatar can use it.
33. A33 [P2] Given I mark a draft as wishlist, When I save, Then it is stored as a wishlist item and is not counted in the wardrobe total.

## Wear log and laundry (#wear)

34. A34 [P1] Given the wardrobe is empty, When I open the wear view, Then I see an empty state that says to add clothes first, with a button to the add view.
35. A35 [P1] Given I have items, When I upload a photo of today's outfit, Then the app asks which wardrobe pieces I am wearing and shows a pick list of my items to confirm.
36. A36 [P1] Given AI with vision is available, When the photo is analysed, Then suggested pieces are pre-selected, only ids that exist in my wardrobe are kept, and I can add or remove pieces before confirming.
37. A37 [P1] Given AI is unavailable or the analysis fails, When I upload the photo or skip the photo, Then I can pick the pieces by hand from the full list and log the wear.
38. A38 [P1] Given I confirm a selection, When the log is saved, Then exactly one wear log is created through `W.model.logWear` with the chosen ids, the date, and the photo if one was given.
39. A39 [P1] Given no pieces are selected, When I try to log the wear, Then the log button is disabled or a message asks me to choose at least one piece, and no log is created.
40. A40 [P1] Given a logged wear, When I view the items, Then each item's wear count rises by one and its last worn date is the log date.
41. A41 [P1] Given a washable item reaches its wears-before-wash number, When the wear is logged, Then its state becomes "wash"; below that number it becomes "worn".
42. A42 [P1] Given shoes, belts, bags, hats, ties or jewellery are logged, When the wear is saved, Then they are counted as worn but never enter the laundry list.
43. A43 [P1] Given items are in state "wash", When I open the laundry section, Then all of them and only them are listed, with a count, so I know what is in the wash.
44. A44 [P1] Given nothing is in the wash, When I open the laundry section, Then I see a clear "nothing to wash" state rather than a blank area.
45. A45 [P1] Given items in the laundry list, When I mark some or all as washed, Then they return to "clean" with wears since wash reset to 0 and leave the list.
46. A46 [P1] Given an item is in the wash, When I pick pieces for today's wear, Then it is marked "in the wash" in the pick list and choosing it asks me to confirm rather than failing silently.
47. A47 [P1] Given past logs exist, When I open the wear history, Then logs are listed newest first with date, pieces and photo if present; with no logs, an empty state invites me to log today's outfit.
48. A48 [P2] Given a wear log, When I delete it after confirming, Then it leaves the history and the affected items' wear counts and last worn dates recalculate.
49. A49 [P2] Given items in state "worn", When I open the laundry section, Then I see how many more wears each has before it needs washing, to plan the next wash.
50. A50 [P2] Given I logged a wear on a wrong day, When I log, Then I can choose a past date instead of today, and a future date is refused.

## Try-on and body (#tryon)

51. A51 [P1] Given no body profile is saved, When I open try-on, Then the avatar appears with default proportions and I am invited to enter height, measurements, build and skin tone.
52. A52 [P1] Given the body form, When I enter height and measurements in cm and save, Then out-of-range or non-numeric values are refused with a message, valid values are stored in the profile, and the avatar updates.
53. A53 [P1] Given the body photo step, When it is shown, Then it states before upload that photos must show me fully clothed, and I must confirm that before the upload continues.
54. A54 [P1] Given AI with vision is available, When body photos are analysed, Then it estimates proportions as editable suggestions, and if it reports the person is not clothed the photo is rejected, not stored, and I am told why.
55. A55 [P1] Given AI is unavailable, When I reach the body step, Then I can set up the body completely from typed measurements, and the photo-estimate option is explained as unavailable.
56. A56 [P1] Given the "keep body photos" setting is off, When analysis ends, Then body photos are not saved to the profile; in every case body photos and measurements never appear in shares.
57. A57 [P1] Given wardrobe items exist, When I select a top, a bottom, a layer, shoes and socks, Then the avatar wears each in the item's colour, one per slot, and choosing another item in a slot replaces the first.
58. A58 [P1] Given the wardrobe is empty, When I open try-on, Then the avatar shows in its base layer and an empty state offers a button to add clothes.
59. A59 [P2] Given a tried-on combination, When I save it as an outfit, Then an outfit with those item ids is stored and can be reopened in try-on later; pieces in the wash are flagged in the picker.

## Avatar (avatar.js) and cross-cutting

60. A60 [P1] Given a mounted avatar, When I drag, press the rotate controls or use the left and right arrow keys, Then it turns through a full 360 degrees; it always wears a base layer, falls back to a 2D figure with the same controls when WebGL or three.js is missing, and is disposed when I leave the view.

Cross-cutting checks that apply to every criterion above (test once per view, P1):

- Narrow phone: at 360px wide there is no horizontal page scroll, no clipped text or buttons, and every touch target is at least 44px.
- Keyboard: every action is reachable with Tab and operable with Enter or Space, focus is visible, modals close with Escape, and icon-only buttons have an accessible name.
- Async: every save, upload and AI call disables its button, shows a spinner, and ends in either a result or a plain error with a next step.
- Data honesty: no sample data, and no stored or AI text is inserted as HTML.

## Requirements a browser app cannot truly meet, and what Wearly does instead

- **Photoreal 3D scan of the person.** A browser cannot rebuild an accurate body mesh or a lifelike face from a few photos. Wearly builds a proportional avatar from height, measurements, build and skin tone, optionally estimated from clothed photos by AI, and says it is an approximation.
- **True fit and drape of each garment.** Real cloth simulation needs the garment's cut, fabric and size data. Wearly shows each piece as a generic garment shape for its category in the item's colour, so it previews colour and combination, not fit.
- **The actual shoe or garment in 3D.** One flat photo does not give a 3D model. Shoes and clothes appear as category shapes in the item's colour; the real photo is shown beside the avatar.
- **Studio-grade photo clean-up.** Precise background removal is not available without a dedicated image service. Wearly downsizes and compresses photos and frames them in a uniform tile; AI reads details from the photo but does not edit it.
- **Guaranteed check that body photos are clothed.** Only possible when AI vision is available, and it can be wrong. Wearly requires the user's confirmation every time, uses the AI check when it can, and does not keep body photos unless the user opts in.
- **Automatic recognition of every worn piece.** Matching a photo to wardrobe items is a suggestion, never certain. The user always confirms the list before a wear is logged.
- **Knowing what is physically in the washing machine.** The app only knows what has been logged. Laundry state is derived from logged wears and the user marking items washed.
- **Direct live camera capture.** Camera APIs are blocked here. The file picker is used, which offers the phone camera on mobile.

## Notes for the lead (gaps found in core.js, not criteria)

- `W.store.remove('items', id)` does not cascade: wear logs, outfits, plans and goals keep the dead id. `W.model.outfitItems` filters missing items, but views that read `wearlog.itemIds` directly must do the same (A15).
- `W.model.logWear` always moves a washable item to "worn" or "wash", including one already in the wash, and has no undo; A48 needs the view to recompute, since laundry counters are not rolled back by deleting a log.
- `W.SLOTS` puts Dresses in top, Swimwear and Nightwear in bottom, Suit sets in layer only, so a dress or suit set will not cover the legs on the avatar unless avatar.js special-cases it.
- "Ask the app about unworn clothes" belongs to the stylist view (set B); the closet only needs the data in A08 and A09.
