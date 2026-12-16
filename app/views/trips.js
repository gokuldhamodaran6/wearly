/* Wearly view: Trips and friends. Private trips and packing lists; snapshot shares and feedback with friends. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;
  const SENSITIVE = ['Gym wear', 'Swimwear', 'Innerwear', 'Nightwear'];
  const PERMS = [['view', 'View only'], ['rate', 'View and rate'], ['suggest', 'Rate and suggest']];
  const MAX_DAYS = 30, MAX_INLINE = 400000;
  const str = (v, n) => String(v == null ? '' : v).slice(0, n || 120);
  const arr = (v) => Array.isArray(v) ? v : [];
  const expired = (s) => !!(s.expires && String(s.expires) < W.today());
  const permLabel = (p) => (PERMS.find((x) => x[0] === p) || PERMS[0])[1];
  const dateInput = (value, min) => h('input', { type: 'date', value: value || '', min: min || null });

  if (!document.getElementById('wv-tap-style')) document.head.appendChild(h('style', { id: 'wv-tap-style' }, 'body:has(#main.wv-tap) :is(.chip,.btn-sm){min-height:44px}'));
  if (!document.getElementById('trips-style')) {
    document.head.appendChild(h('style', { id: 'trips-style' },
      '.trips-notice{background:var(--orange-t);border-radius:12px;padding:12px 14px;color:var(--ink)}' +
      '.trips-info{background:var(--brand-t);border-radius:12px;padding:12px 14px;color:var(--ink)}' +
      '.trips-day{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding:12px 0;border-top:1px solid var(--tile)}' +
      '.trips-day:first-child{border-top:0}' +
      '@media (min-width:821px){.trips-day{grid-template-columns:120px minmax(0,220px) minmax(0,1fr);align-items:center}}' +
      '.trips-strip{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-start}' +
      '.trips-piece{display:flex;flex-direction:column;gap:4px;width:72px;font-size:11px;color:var(--muted);overflow-wrap:anywhere}' +
      '.trips-star{width:44px;height:44px;border-radius:10px;border:1px solid var(--line);background:#fff;color:var(--muted);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}' +
      '.trips-star.on{color:var(--brand);border-color:var(--brand)}.trips-star.on svg path{fill:currentColor}' +
      '.trips-star:disabled{opacity:.6}' +
      '.trips-pick{border:2px solid var(--line)}.trips-pick[aria-pressed="true"]{border-color:var(--brand);background:var(--brand-t)}' +
      '.trips-check{display:flex;align-items:center;gap:12px;min-height:44px;flex:1;min-width:0;cursor:pointer}' +
      '.trips-check input{width:22px;height:22px;flex:none;accent-color:var(--brand)}' +
      '.trips-outfit{border-top:1px solid var(--tile);padding-top:14px;display:flex;flex-direction:column;gap:10px}'));
  }

  /* run an async action from a button: disable, show a spinner, report failures plainly */
  function act(label, fn, opts) {
    const b = W.ui.btn(label, async () => {
      if (b.disabled) return;
      const kids = Array.from(b.childNodes); b.disabled = true; b.textContent = ''; b.appendChild(W.ui.spinner());
      try { await fn(b); } catch (e) { console.error(e); W.ui.toast('That did not work. Check your connection and try again.'); }
      finally { b.disabled = false; b.textContent = ''; kids.forEach((k) => b.appendChild(k)); }
    }, opts);
    return b;
  }

  function buildDays(start, end, old) {
    old = arr(old); const n = W.daysBetween(start, end) + 1, d0 = W.parseYmd(start), out = [];
    const overlap = old.some((d) => d.date >= start && d.date <= end);
    for (let i = 0; i < n; i++) {
      const date = W.ymd(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i));
      const prev = overlap ? old.find((d) => d.date === date) : old[i];
      out.push({ date, label: prev ? prev.label || '' : '', outfitId: prev ? prev.outfitId || null : null });
    }
    return out;
  }
  const dayItems = (day) => { const o = day.outfitId && W.store.get('outfits', day.outfitId); return o ? W.model.outfitItems(o) : []; };

  /* small inline copy of a photo for a share, so shared docs stay light */
  async function shrink(ref) {
    try { const small = await W.img.resize(await W.img.blob(ref), 240);
      return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(small); });
    } catch (e) { return null; }
  }
  /* SNAPSHOT for a share: only name, category, colour and photo of each item. No ids, prices or notes. */
  async function snapshot(groups, includeSensitive) {
    const hide = W.store.profile().settings ? W.store.profile().settings.hideSensitiveFromSharing !== false : true;
    let bytes = 0, noPhoto = 0, count = 0; const left = [], outfits = [];
    for (const g of groups) {
      const items = [];
      for (const it of g.items) {
        if (hide && !includeSensitive && SENSITIVE.includes(it.category)) { left.push(it.name || it.category); continue; }
        let photo = null;
        if (it.photo && String(it.photo).indexOf('asset:') === 0) photo = it.photo;
        else if (it.photo) { const p = await shrink(it.photo); if (p && bytes + p.length <= MAX_INLINE) { photo = p; bytes += p.length; } else noPhoto++; }
        items.push({ name: str(it.name || it.category, 80), category: W.CATEGORIES.includes(it.category) ? it.category : 'Other', colorHex: W.ui.safeHex(it.colorHex), photo });
        count++;
      }
      outfits.push({ label: str(g.label, 80), date: g.date || null, items });
    }
    return { outfits, left, noPhoto, count };
  }
  async function removeShare(id) {
    for (const f of W.store.all('feedback').filter((x) => x.shareId === id)) await W.store.remove('feedback', f.id);
    await W.store.remove('shares', id);
    for (const t of W.store.all('trips').filter((x) => x.shareId === id)) await W.store.patch('trips', t.id, { shareId: null });
  }

  W.views.trips = {
    render(root, params) {
      let tab = 'mine', dead = false, mute = 0, loading = false;
      root.classList.add('wv-tap');
      const names = {}, drafts = {}, open = {};
      let direct = arr(params && params.itemIds).map((id) => W.store.get('items', id)).filter(Boolean);
      const quiet = async (fn) => { mute++; try { return await fn(); } finally { mute--; } };
      const canShare = () => !!W.caps.db;
      const who = (id) => names[id] || 'A friend';

      async function load() {
        loading = true; draw(); mute++;
        try {
          await W.store.refresh('shares'); await W.store.refresh('feedback');
          const ids = {}; W.store.all('shares').forEach((s) => { if (s.ownerId) ids[s.ownerId] = 1; }); W.store.all('feedback').forEach((f) => { if (f.uid) ids[f.uid] = 1; });
          const need = Object.keys(ids).filter((id) => id !== W.uid && !names[id]);
          if (need.length && W.userApi && typeof W.userApi.profiles === 'function') {
            try { const got = await W.userApi.profiles(need); need.forEach((id) => { if (got && got[id] && got[id].name) names[id] = str(got[id].name, 60); }); } catch (e) { /* names are optional */ }
          }
        } finally { mute--; loading = false; if (!dead) draw(); }
      }

      /* ---------- modals ---------- */
      function tripForm(trip) {
        const name = h('input', { type: 'text', maxlength: 60, value: trip ? trip.name : '', placeholder: 'Where are you going?' });
        const start = dateInput(trip ? trip.start : W.today()), end = dateInput(trip ? trip.end : W.today());
        const err = h('p', { role: 'alert', style: { color: 'var(--danger)' } });
        const save = act(trip ? 'Save trip' : 'Create trip', async () => {
          const n = name.value.trim(), s = start.value, e = end.value;
          if (!n) { err.textContent = 'Give the trip a name.'; name.focus(); return; }
          if (!s || !e) { err.textContent = 'Choose a start date and an end date.'; return; }
          if (e < s) { err.textContent = 'The end date must be on or after the start date.'; end.focus(); return; }
          if (W.daysBetween(s, e) + 1 > MAX_DAYS) { err.textContent = 'A trip can be up to ' + MAX_DAYS + ' days. Split longer travel into two trips.'; end.focus(); return; }
          const cur = trip ? W.store.get('trips', trip.id) : null;
          const saved = await W.store.put('trips', Object.assign({}, cur || { packed: [] }, { name: n, start: s, end: e, days: buildDays(s, e, cur ? cur.days : []) }));
          open[saved.id] = true; m.close(); W.ui.toast(trip ? 'Trip updated.' : 'Trip created. Now pick an outfit for each day.');
        }, { primary: true });
        const m = W.ui.modal({ title: trip ? 'Edit trip' : 'New trip', body: h('div', { class: 'col' }, W.ui.field('Trip name', name), h('div', { class: 'grid cols-2' }, W.ui.field('Start date', start), W.ui.field('End date', end)),
          trip ? h('p', { class: 'muted small' }, 'Days that stay inside the new dates keep their outfits.') : null, err), actions: [save, W.ui.btn('Cancel', () => m.close())] });
        name.focus();
      }

      function outfitPicker(tripId, idx) {
        const trip = W.store.get('trips', tripId); if (!trip || !trip.days[idx]) return;
        const day = trip.days[idx], autoName = trip.name + ' day ' + (idx + 1);
        const curOutfit = day.outfitId ? W.store.get('outfits', day.outfitId) : null;
        const outfits = W.store.all('outfits'), items = W.model.items();
        let mode = outfits.length ? 'saved' : 'items', chosen = day.outfitId || null;
        const picked = new Set(curOutfit ? arr(curOutfit.itemIds) : []);
        const body = h('div', { class: 'col' });
        const setDay = async (outfitId) => { const t = W.store.get('trips', tripId); if (!t) return;
          await W.store.patch('trips', tripId, { days: t.days.map((d, i) => i === idx ? Object.assign({}, d, { outfitId }) : d) }); };
        const save = act('Save outfit', async () => {
          if (mode === 'saved') { if (!chosen) { W.ui.toast('Choose one of your saved outfits first.'); return; } await setDay(chosen); }
          else {
            const ids = Array.from(picked).filter((id) => W.store.get('items', id));
            if (!ids.length) { W.ui.toast('Tap at least one item for this day.'); return; }
            const reuse = curOutfit && curOutfit.name === autoName;
            const o = await W.store.put('outfits', reuse ? Object.assign({}, curOutfit, { itemIds: ids }) : { name: autoName, itemIds: ids, occasion: 'Travel', source: 'manual', note: '' });
            await setDay(o.id);
          }
          m.close(); W.ui.toast('Outfit saved for day ' + (idx + 1) + '.');
        }, { primary: true });
        const paint = () => {
          body.textContent = '';
          body.appendChild(h('div', { class: 'row' }, W.ui.chip('Saved outfits', mode === 'saved', () => { mode = 'saved'; paint(); }), W.ui.chip('Pick items', mode === 'items', () => { mode = 'items'; paint(); })));
          if (mode === 'saved') {
            if (!outfits.length) { body.appendChild(W.ui.empty('You have no saved outfits yet. Pick items for this day instead.', W.ui.btn('Pick items', () => { mode = 'items'; paint(); }))); return; }
            outfits.forEach((o) => body.appendChild(h('button', { type: 'button', class: 'tile trips-pick', 'aria-pressed': chosen === o.id ? 'true' : 'false', style: { padding: '10px', gap: '8px' }, onclick: () => { chosen = o.id; paint(); } },
              h('span', { class: 'strong' }, o.name || 'Outfit'), h('span', { class: 'trips-strip' }, W.model.outfitItems(o).slice(0, 6).map((it) => W.ui.thumb(it, 44))))));
          } else {
            if (!items.length) { body.appendChild(W.ui.empty('Your closet is empty. Add a few clothes, then come back to plan this day.', W.ui.btn('Add an item', () => { m.close(); W.go('add'); }, { primary: true }))); return; }
            body.appendChild(h('p', { class: 'muted small' }, 'Tap everything you will wear on this day. It is saved as "' + autoName + '".'));
            body.appendChild(h('div', { class: 'grid tiles' }, items.map((it) => { const b = h('button', { type: 'button', class: 'tile trips-pick', 'aria-pressed': picked.has(it.id) ? 'true' : 'false',
              onclick: () => { if (picked.has(it.id)) picked.delete(it.id); else picked.add(it.id); b.setAttribute('aria-pressed', picked.has(it.id) ? 'true' : 'false'); } },
              W.ui.thumb(it), h('span', { class: 'meta' }, h('span', { class: 'strong small' }, it.name || it.category), h('span', { class: 'muted small' }, it.category))); return b; })));
          }
        };
        const m = W.ui.modal({ title: 'Day ' + (idx + 1) + ' outfit, ' + W.fmtDate(day.date), body, actions: [save, day.outfitId ? act('Clear this day', async () => { await setDay(null); m.close(); }) : null, W.ui.btn('Cancel', () => m.close())] });
        paint();
      }

      /* o: {kind, title, groups:[{label,date,items:[item]}], tripId} */
      function shareModal(o) {
        const profile = W.store.profile(), set = profile.settings || {};
        const trip = o.tripId ? W.store.get('trips', o.tripId) : null;
        const existing = trip && trip.shareId ? W.store.get('shares', trip.shareId) : null;
        /* same defaults as views/settings.js: rating and suggestions are off until the owner turns them on */
        const allowed = PERMS.filter((p) => p[0] === 'view' || (p[0] === 'rate' && set.friendsCanRate === true) || (p[0] === 'suggest' && set.friendsCanRate === true && set.friendsCanSuggest === true));
        const title = h('input', { type: 'text', maxlength: 80, value: existing ? existing.title : o.title });
        const wanted = existing && allowed.some((p) => p[0] === existing.permission) ? existing.permission : allowed[allowed.length - 1][0];
        const perm = h('select', {}, allowed.map((p) => h('option', { value: p[0], selected: p[0] === wanted }, p[1])));
        const until = dateInput(existing && existing.expires && !expired(existing) ? existing.expires : '', W.today());
        const hide = set.hideSensitiveFromSharing !== false;
        const priv = []; o.groups.forEach((g) => g.items.forEach((it) => { if (SENSITIVE.includes(it.category) && !priv.includes(it.name || it.category)) priv.push(it.name || it.category); }));
        const include = h('input', { type: 'checkbox' });
        const err = h('p', { role: 'alert', style: { color: 'var(--danger)' } });
        const go = act(existing ? 'Update share' : 'Share', async () => {
          const t = title.value.trim();
          if (!t) { err.textContent = 'Give the share a title your friends will recognise.'; title.focus(); return; }
          if (until.value && until.value < W.today()) { err.textContent = 'The end date cannot be in the past. Leave it empty to share until you stop.'; return; }
          const snap = await snapshot(o.groups, include.checked);
          if (!snap.count) { err.textContent = 'Nothing would be shared: every item is in a private category. Tick "Include them" or choose other outfits.'; return; }
          const doc = { ownerId: W.uid, ownerName: str(profile.name || W.userName, 60), title: str(t, 80), kind: o.kind, permission: perm.value, expires: until.value || null, active: true, outfits: snap.outfits };
          if (existing) { doc.id = existing.id; doc.createdAt = existing.createdAt; }
          const saved = await W.store.put('shares', doc);
          if (o.tripId) await W.store.patch('trips', o.tripId, { shareId: saved.id });
          m.close();
          W.ui.toast('Shared with friends.' + (snap.left.length ? ' Left out: ' + snap.left.join(', ') + '.' : '') + (snap.noPhoto ? ' ' + snap.noPhoto + ' photos were too large, so drawings are shown instead.' : ''));
          if (o.done) o.done();
        }, { primary: true, icon: 'send' });
        const preview = h('div', { class: 'col', 'aria-live': 'polite' });
        const paintPreview = () => {
          preview.textContent = ''; let shown = 0, leftOut = 0;
          const rows = o.groups.map((g) => { const its = g.items.filter((it) => { const out = hide && !include.checked && SENSITIVE.includes(it.category); if (out) leftOut++; return !out; }); shown += its.length;
            return h('div', { class: 'trips-outfit trips-prev' }, h('p', { class: 'strong' }, str(g.label, 80) + (g.date ? ', ' + W.fmtDate(g.date) : '')),
              its.length ? h('div', { class: 'trips-strip' }, its.map((it) => h('div', { class: 'trips-piece' }, W.ui.thumb(it, 56), str(it.name || it.category, 80)))) : h('p', { class: 'muted small' }, 'Nothing from this outfit will be shown.')); });
          preview.appendChild(h('h3', {}, 'What friends will see'));
          preview.appendChild(h('p', { class: 'muted small' }, shown + (shown === 1 ? ' item' : ' items') + ' in ' + o.groups.length + (o.groups.length === 1 ? ' outfit' : ' outfits') + (leftOut ? '. ' + leftOut + (leftOut === 1 ? ' item is' : ' items are') + ' left out.' : '.')));
          rows.forEach((r) => preview.appendChild(r));
        };
        include.addEventListener('change', paintPreview); paintPreview();
        const body = h('div', { class: 'col' },
          h('p', { class: 'muted' }, 'Friends see a copy of these outfits: item names, categories, colours and photos. Prices, sizes, notes, measurements and body photos are never shared.'),
          W.ui.field('Title', title), W.ui.field('Friends can', perm),
          allowed.length < PERMS.length ? h('p', { class: 'muted small' }, 'Rating and suggestions can be switched on in Privacy and data.') : null,
          W.ui.field('Stop sharing after (optional)', until),
          hide && priv.length ? h('div', { class: 'trips-notice col' }, h('p', {}, 'Left out to protect your privacy (' + SENSITIVE.join(', ').toLowerCase() + '): ' + priv.join(', ') + '.'),
            h('label', { class: 'trips-check' }, include, h('span', {}, 'Include them'))) : null,
          preview,
          existing ? h('p', { class: 'muted small' }, 'This replaces the copy your friends see now. Their ratings stay.') : null, err);
        const m = W.ui.modal({ title: o.kind === 'trip' ? 'Share trip with friends' : 'Share outfit with friends', body, actions: [go, W.ui.btn('Cancel', () => m.close())] });
      }
      const shareBtn = (label, make, sm) => W.ui.btn(label, () => { const o = make(); if (o) shareModal(o); }, { icon: 'users', cls: sm ? 'btn-sm' : '', disabled: !canShare() });
      const tripShare = (id) => { const t = W.store.get('trips', id); if (!t) return null;
        const groups = t.days.map((d, i) => ({ label: d.label || 'Day ' + (i + 1), date: d.date, items: dayItems(d) })).filter((g) => g.items.length);
        if (!groups.length) { W.ui.toast('Pick an outfit for at least one day first.'); return null; }
        return { kind: 'trip', title: t.name, groups, tripId: id }; };

      /* ---------- My trips ---------- */
      function packing(trip) {
        const uses = {}, order = [];
        trip.days.forEach((d) => dayItems(d).forEach((it) => { if (!uses[it.id]) { uses[it.id] = 0; order.push(it); } uses[it.id]++; }));
        if (!order.length) return h('p', { class: 'muted' }, 'Your packing list appears here once a day has an outfit.');
        const packed = new Set(arr(trip.packed).filter((id) => uses[id]));
        const count = h('span', { class: 'badge', 'aria-live': 'polite' }, packed.size + ' of ' + order.length + ' packed');
        const box = h('div', { class: 'col' }, h('div', { class: 'row spread' }, h('h3', {}, 'Packing list'), count));
        W.CATEGORIES.concat(['']).forEach((cat) => {
          const list = order.filter((it) => cat ? it.category === cat : !W.CATEGORIES.includes(it.category)); if (!list.length) return;
          box.appendChild(h('div', {}, h('p', { class: 'small strong muted' }, cat || 'Other'), list.map((it) => {
            const warn = [], state = W.model.laundry(it), n = uses[it.id];
            if (state === 'wash') warn.push('In the laundry: wash before you pack');
            else if (state === 'worn') warn.push('Worn since its last wash');
            const leftWears = W.model.wearsBeforeWash(it) - (state === 'clean' ? 0 : (it.wearsSinceWash || 0));
            if (!W.noWash(it.category) && state !== 'wash' && n > leftWears) warn.push('Planned for ' + n + ' days, needs a wash after ' + Math.max(leftWears, 0) + (leftWears === 1 ? ' wear' : ' wears'));
            const cb = h('input', { type: 'checkbox', checked: packed.has(it.id), onchange: async () => {
              const t = W.store.get('trips', trip.id); if (!t) return; const p = new Set(arr(t.packed)); if (cb.checked) p.add(it.id); else p.delete(it.id);
              if (cb.checked) packed.add(it.id); else packed.delete(it.id); count.textContent = packed.size + ' of ' + order.length + ' packed';
              try { await quiet(() => W.store.patch('trips', trip.id, { packed: Array.from(p) })); } catch (e) { W.ui.toast('Could not save that tick. Try again.'); }
            } });
            return h('div', { class: 'list-row' }, h('label', { class: 'trips-check' }, cb, W.ui.thumb(it, 44), h('span', { class: 'col', style: { gap: '2px' } },
              h('span', {}, (it.name || it.category) + (n > 1 ? ' (' + n + ' days)' : '')), warn.map((w) => h('span', {}, h('span', { class: 'badge badge-warn' }, w))))));
          })));
        });
        return box;
      }

      function tripCard(trip) {
        const days = arr(trip.days), share = trip.shareId ? W.store.get('shares', trip.shareId) : null, planned = days.filter((d) => dayItems(d).length).length;
        const isOpen = !!open[trip.id];
        const card = h('section', { class: 'card' }, h('div', { class: 'row spread' },
          h('div', {}, h('h2', {}, trip.name), h('p', { class: 'muted' }, W.fmtDate(trip.start) + ' to ' + W.fmtDate(trip.end, { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + days.length + (days.length === 1 ? ' day' : ' days') + ' · ' + planned + ' planned')),
          share ? h('span', { class: 'badge ' + (share.active && !expired(share) ? 'badge-ok' : '') }, share.active && !expired(share) ? 'Shared with friends' : 'Sharing stopped') : null),
          h('div', { class: 'row' },
            W.ui.btn(isOpen ? 'Hide days' : 'Plan days and packing', () => { open[trip.id] = !isOpen; draw(); }, { primary: !isOpen, cls: 'btn-sm' }),
            shareBtn(share ? 'Update share' : 'Share with friends', () => tripShare(trip.id), true),
            W.ui.btn('Edit', () => tripForm(trip), { icon: 'edit', cls: 'btn-sm' }),
            act('Delete', async () => {
              if (!(await W.ui.confirm('Delete this trip?', 'The trip and its packing list are removed' + (share ? ', and so is its share with friends and their feedback' : '') + '. Outfits you made for it stay in your saved outfits.', 'Delete trip'))) return;
              if (share) await removeShare(share.id);
              await W.store.remove('trips', trip.id); W.ui.toast('Trip deleted.');
            }, { icon: 'trash', cls: 'btn-sm btn-danger' })));
        if (!isOpen) return card;
        card.appendChild(h('div', {}, days.map((d, i) => {
          const its = dayItems(d), o = d.outfitId ? W.store.get('outfits', d.outfitId) : null;
          const label = h('input', { type: 'text', class: 'input', maxlength: 60, value: d.label || '', placeholder: 'Plan for the day', 'aria-label': 'Label for day ' + (i + 1), onchange: async () => {
            const t = W.store.get('trips', trip.id); if (!t) return;
            try { await quiet(() => W.store.patch('trips', trip.id, { days: t.days.map((x, j) => j === i ? Object.assign({}, x, { label: label.value.trim() }) : x) })); } catch (e) { W.ui.toast('Could not save the label. Try again.'); }
          } });
          return h('div', { class: 'trips-day' }, h('div', {}, h('p', { class: 'strong' }, 'Day ' + (i + 1)), h('p', { class: 'muted small' }, W.fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' }))), label,
            h('div', { class: 'row' }, its.length ? h('div', { class: 'trips-strip', title: o ? o.name : '' }, its.slice(0, 6).map((it) => W.ui.thumb(it, 44)), its.length > 6 ? h('span', { class: 'muted small' }, '+' + (its.length - 6)) : null) : h('span', { class: 'muted' }, 'No outfit yet'),
              W.ui.btn(its.length ? 'Change' : 'Choose outfit', () => outfitPicker(trip.id, i), { cls: 'btn-sm', aria: (its.length ? 'Change outfit for day ' : 'Choose outfit for day ') + (i + 1) }),
              its.length ? shareBtn('Share', () => ({ kind: 'outfit', title: trip.name + ': ' + (d.label || 'day ' + (i + 1)), groups: [{ label: d.label || 'Day ' + (i + 1), date: d.date, items: its }] }), true) : null));
        })));
        card.appendChild(packing(trip));
        return card;
      }

      function mine(box) {
        if (direct.length) box.appendChild(h('section', { class: 'card' }, h('h2', {}, 'Share this outfit'), h('div', { class: 'trips-strip' }, direct.map((it) => h('div', { class: 'trips-piece' }, W.ui.thumb(it, 72), it.name || it.category))),
          h('div', { class: 'row' }, W.ui.btn('Share this outfit', () => shareModal({ kind: 'outfit', title: 'What do you think of this outfit?', groups: [{ label: 'Outfit', date: null, items: direct }], done: () => { direct = []; tab = 'by'; load(); } }), { primary: true, icon: 'users', disabled: !canShare() }),
            W.ui.btn('Not now', () => { direct = []; draw(); }))));
        const trips = W.store.all('trips').sort((a, b) => String(a.start).localeCompare(String(b.start)));
        if (!trips.length) { box.appendChild(W.ui.empty('No trips yet. Create one to plan an outfit for each day and get a packing list.', W.ui.btn('New trip', () => tripForm(null), { primary: true, icon: 'plus' }))); return; }
        if (!Object.keys(open).length) open[(trips.find((t) => t.end >= W.today()) || trips[trips.length - 1]).id] = true;
        trips.forEach((t) => box.appendChild(tripCard(t)));
      }

      /* ---------- Shared by me ---------- */
      function byMe(box) {
        const shares = W.store.all('shares').filter((s) => s.ownerId === W.uid).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        if (!shares.length) { box.appendChild(W.ui.empty('You have not shared anything yet. Open a trip and choose "Share with friends".', W.ui.btn('Go to my trips', () => { tab = 'mine'; draw(); }))); return; }
        shares.forEach((s) => {
          const fb = W.store.all('feedback').filter((f) => f.shareId === s.id), live = s.active && !expired(s);
          const card = h('section', { class: 'card' }, h('div', { class: 'row spread' }, h('div', {}, h('h2', {}, s.title || 'Shared outfits'),
            h('p', { class: 'muted' }, (s.kind === 'trip' ? 'Trip' : 'Outfit') + ' · ' + permLabel(s.permission) + ' · ' + (s.expires ? (expired(s) ? 'Ended ' : 'Ends ') + W.fmtDate(s.expires, { day: 'numeric', month: 'short', year: 'numeric' }) : 'No end date'))),
            h('span', { class: 'badge ' + (live ? 'badge-ok' : 'badge-warn') }, live ? 'Active' : (s.active ? 'Expired' : 'Stopped'))));
          arr(s.outfits).forEach((o, idx) => {
            const rates = fb.filter((f) => f.type === 'rating' && f.outfitIdx === idx).map((f) => Math.min(5, Math.max(1, Math.round(Number(f.stars) || 0)))).filter((n) => n >= 1);
            const notes = fb.filter((f) => (f.type === 'suggestion' || f.type === 'question') && f.outfitIdx === idx && f.text);
            card.appendChild(h('div', { class: 'trips-outfit' }, h('div', { class: 'row spread' }, h('h3', {}, (o.label || 'Outfit ' + (idx + 1)) + (o.date ? ', ' + W.fmtDate(o.date) : '')),
              h('span', { class: 'row small' }, W.ui.icon('star', 16), rates.length ? (rates.reduce((a, b) => a + b, 0) / rates.length).toFixed(1) + ' of 5 from ' + rates.length + (rates.length === 1 ? ' rating' : ' ratings') : 'No ratings yet')),
              h('div', { class: 'trips-strip' }, arr(o.items).map((it) => W.ui.thumb(it, 44))),
              notes.map((f) => h('div', { class: 'list-row', style: { flexWrap: 'wrap' } }, h('div', { class: 'col', style: { flex: '1 1 200px', gap: '2px' } },
                h('span', { class: 'small muted' }, who(f.uid) + (f.type === 'question' ? ' asked' : ' suggested')), h('span', { style: { overflowWrap: 'anywhere' } }, str(f.text, 500))),
                f.status === 'accepted' || f.status === 'dismissed' ? h('span', { class: 'badge ' + (f.status === 'accepted' ? 'badge-ok' : '') }, f.status === 'accepted' ? 'Accepted' : 'Dismissed')
                  : h('span', { class: 'row' }, act('Accept', () => W.store.patch('feedback', f.id, { status: 'accepted' }), { cls: 'btn-sm' }), act('Dismiss', () => W.store.patch('feedback', f.id, { status: 'dismissed' }), { cls: 'btn-sm' }))))));
          });
          card.appendChild(h('div', { class: 'row' },
            s.active ? act('Stop sharing', async () => { await W.store.patch('shares', s.id, { active: false }); W.ui.toast('Stopped. Friends can no longer see it.'); }, { cls: 'btn-sm' })
              : null,
            act('Delete share', async () => {
              if (!(await W.ui.confirm('Delete this share?', 'The shared copy and all ratings, suggestions and questions on it are removed for everyone. Your own wardrobe and trips are not changed.', 'Delete share'))) return;
              await removeShare(s.id); W.ui.toast('Share deleted.');
            }, { icon: 'trash', cls: 'btn-sm btn-danger' })));
          box.appendChild(card);
        });
      }

      /* ---------- From friends ---------- */
      function starControl(share, idx) {
        const id = share.id + '_' + W.uid + '_' + idx, cur = W.store.get('feedback', id);
        let val = cur ? Math.min(5, Math.max(0, Math.round(Number(cur.stars) || 0))) : 0, saving = false;
        const status = h('span', { class: 'muted small', 'aria-live': 'polite' }), btns = [];
        const paint = () => { btns.forEach((b, i) => { b.setAttribute('aria-pressed', i + 1 === val ? 'true' : 'false'); b.classList.toggle('on', i < val); }); status.textContent = val ? 'You rated this ' + val + ' of 5' : 'Not rated yet'; };
        for (let n = 1; n <= 5; n++) btns.push(h('button', { type: 'button', class: 'trips-star', 'aria-label': n + (n === 1 ? ' star' : ' stars'), onclick: async () => {
          if (saving) return; saving = true; btns.forEach((b) => { b.disabled = true; }); status.textContent = ''; status.appendChild(W.ui.spinner('Saving'));
          try { const prev = W.store.get('feedback', id);
            await quiet(() => W.store.put('feedback', Object.assign({}, prev || {}, { id, shareId: share.id, uid: W.uid, type: 'rating', outfitIdx: idx, stars: n, text: '', status: 'open' }))); val = n;
          } catch (e) { console.error(e); W.ui.toast('Your rating was not saved. Check your connection and try again.'); }
          saving = false; btns.forEach((b) => { b.disabled = false; }); paint(); btns[n - 1].focus();
        } }, W.ui.icon('star', 22)));
        paint();
        return h('div', { class: 'row', role: 'group', 'aria-label': 'Rate this outfit' }, btns, status);
      }
      function noteBox(share, idx) {
        const key = share.id + '_' + idx;
        const ta = h('textarea', { maxlength: 500, value: drafts[key] || '', placeholder: 'For example: swap the jacket for something lighter', oninput: () => { drafts[key] = ta.value; } });
        const send = (type) => async () => {
          const text = ta.value.trim(); if (!text) { W.ui.toast('Write something first.'); ta.focus(); return; }
          delete drafts[key];
          await W.store.put('feedback', { shareId: share.id, uid: W.uid, type, outfitIdx: idx, text: str(text, 500), status: 'open' });
          W.ui.toast(type === 'question' ? 'Question sent.' : 'Suggestion sent.');
        };
        const sent = W.store.all('feedback').filter((f) => f.shareId === share.id && f.uid === W.uid && f.outfitIdx === idx && f.type !== 'rating' && f.text);
        return h('div', { class: 'col' }, W.ui.field('Suggestion or question', ta), h('div', { class: 'row' }, act('Send suggestion', send('suggestion'), { icon: 'send', cls: 'btn-sm' }), act('Ask a question', send('question'), { cls: 'btn-sm' })),
          sent.map((f) => h('p', { class: 'small muted', style: { overflowWrap: 'anywhere' } }, (f.type === 'question' ? 'You asked: ' : 'You suggested: ') + str(f.text, 500) + (f.status === 'accepted' ? ' (accepted)' : f.status === 'dismissed' ? ' (dismissed)' : ''))));
      }
      function fromFriends(box) {
        box.appendChild(h('div', { class: 'row spread' }, h('p', { class: 'muted', style: { flex: '1 1 240px' } }, 'How a friend gets access: the owner shares this app with them from its Share menu, then the friend opens it and looks under "From friends".'),
          act('Refresh', () => load(), { icon: 'rotate', cls: 'btn-sm' })));
        const shares = W.store.all('shares').filter((s) => s.ownerId && s.ownerId !== W.uid && s.active === true && !expired(s)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        if (!shares.length) { box.appendChild(W.ui.empty(canShare() ? 'Nothing shared with you yet. Ask a friend to share a trip or an outfit, then press Refresh.' : 'Nothing can arrive here while your data is saved on this device only.')); return; }
        shares.forEach((s) => {
          const perm = ['rate', 'suggest'].includes(s.permission) ? s.permission : 'view';
          const card = h('section', { class: 'card' }, h('div', { class: 'row spread' }, h('div', {}, h('h2', {}, str(s.title, 80) || 'Shared outfits'),
            h('p', { class: 'muted' }, 'From ' + (str(s.ownerName, 60) || who(s.ownerId)) + (s.expires ? ' · until ' + W.fmtDate(s.expires) : ''))), h('span', { class: 'badge' }, perm === 'view' ? 'View only' : perm === 'rate' ? 'You can rate' : 'You can rate and suggest')));
          const outfits = arr(s.outfits).slice(0, MAX_DAYS);
          if (!outfits.length) card.appendChild(h('p', { class: 'muted' }, 'This share has no outfits in it.'));
          outfits.forEach((o, idx) => {
            const items = arr(o && o.items).slice(0, 40);
            card.appendChild(h('div', { class: 'trips-outfit' }, h('h3', {}, (str(o && o.label, 80) || 'Outfit ' + (idx + 1)) + (o && o.date && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? ', ' + W.fmtDate(o.date) : '')),
              items.length ? h('div', { class: 'trips-strip' }, items.map((it) => h('div', { class: 'trips-piece' }, W.ui.thumb(it || {}, 72), str(it && it.name, 80) || str(it && it.category, 40)))) : h('p', { class: 'muted' }, 'No items shown for this outfit.'),
              perm !== 'view' ? starControl(s, idx) : null, perm === 'suggest' ? noteBox(s, idx) : null));
          });
          box.appendChild(card);
        });
      }

      /* ---------- frame ---------- */
      function draw() {
        if (dead) return;
        root.textContent = '';
        root.appendChild(W.ui.pageHead('Trips and friends', 'Plan what to wear each day, pack from one list, and ask friends what they think.', [W.ui.btn('New trip', () => { tab = 'mine'; tripForm(null); }, { primary: true, icon: 'plus' })]));
        if (!canShare()) root.appendChild(h('p', { class: 'trips-notice', role: 'note' }, 'Your data is saved on this device only, so sharing cannot reach anyone right now. You can still build trips and packing lists here.'));
        const go = (t) => () => { if (tab === t) return; tab = t; if (t === 'mine') draw(); else load(); };
        root.appendChild(h('div', { class: 'row', role: 'group', 'aria-label': 'Sections' }, W.ui.chip('My trips', tab === 'mine', go('mine')), W.ui.chip('Shared by me', tab === 'by', go('by')), W.ui.chip('From friends', tab === 'friends', go('friends'))));
        const box = h('div', { class: 'col', style: { gap: '16px' } }); root.appendChild(box);
        if (tab !== 'mine' && loading) { box.appendChild(W.ui.spinner('Checking for the latest shares')); return; }
        if (tab === 'mine') mine(box); else if (tab === 'by') byMe(box); else fromFriends(box);
      }
      draw();
      const off = W.store.on((c) => { if (mute || dead || loading) return; if (['trips', 'outfits', 'items', 'shares', 'feedback', 'profile'].includes(c)) draw(); });
      return () => { dead = true; off(); root.classList.remove('wv-tap'); };
    }
  };
})();
