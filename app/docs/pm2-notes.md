# PM2 notes: issues outside stylist/planner/trips/settings (not edited by PM2)

Found while driving the app in headless Chrome at 1440, 390 and 360 px (local mode and a stubbed shared database).

1. styles.css: `.chip` and `.btn-sm` have `min-height:36px`, under the 44px touch-target rule in the contract. Worked around only for the four PM2 views with a scoped rule (`body:has(#main.wv-tap) :is(.chip,.btn-sm){min-height:44px}`, added by each of those views and removed on leave). Other views still render 36px chips and small buttons. Fix in styles.css: set both to 44px.
2. styles.css / app.js mobile tab bar: nine tabs at `flex:1 0 64px` need 576px, so at 390px only Home to Planner are visible; Stylist, Friends and Privacy are off-screen and reachable only by scrolling the bar sideways, with no visual hint. Privacy and "Stop sharing" are therefore hard to find on a phone.
3. core.js `W.store.put` updates the cache and returns the doc even when the server save throws (only a toast), and `W.store.remove` swallows errors. Views cannot tell a failed save from a good one. settings.js re-reads with `refresh` after "Delete everything" and reports what is left; other writes are optimistic.
4. Wear goals: progress is derived from the wear log (planner `goalState`). planner.js now writes `progress`/`done` back to the goal doc, but only while the planner is open or next opened. home.js should not trust `goal.done` for wear goals with linked items without recomputing.
5. Settings defaults changed to the most private choice (acceptance B-51): `friendsCanRate:false`, `friendsCanSuggest:false`, `hideSensitiveFromSharing:true`, `keepBodyPhotos:false`, `preferCleanClothes:true`, `unwornDays:90`. Any other view reading `profile.settings` must treat a missing key the same way (unworn lists should use `settings.unwornDays || 90`).
6. Wishlist "Test with my wardrobe" opens `tryon` with `{itemIds:[wishId]}`; the "Not owned yet" label inside try-on (B-23) is tryon.js territory and was not checked by PM2.
7. three.js (cdnjs) was blocked in every PM2 run, so nothing here was exercised with WebGL.
