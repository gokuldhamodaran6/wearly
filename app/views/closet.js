/* Wearly: My closet. Browse, filter and manage wardrobe items. Owned by developer 1. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;

  if (!document.getElementById('closet-style')) {
    document.head.appendChild(h('style', { id: 'closet-style' },
      '.closet-chips .chip{min-height:44px}' +
      '.closet-tile:focus-visible{outline:3px solid var(--brand);outline-offset:2px}' +
      '.closet-tile:hover{border-color:var(--brand)}' +
      '.closet-name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.closet-hero{width:100%;aspect-ratio:4/3;max-height:320px;border-radius:14px}' +
      '.closet-hero svg{width:44%;height:44%}.closet-hero img{object-fit:contain}' +
      '.closet-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}' +
      '.closet-stats>div{background:var(--tile);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:6px}' +
      '.closet-stats .stat{font-size:22px}' +
      '.closet-dl{display:grid;grid-template-columns:minmax(104px,auto) 1fr;gap:6px 14px;margin:0}' +
      '.closet-dl dt{color:var(--muted)}.closet-dl dd{margin:0;overflow-wrap:anywhere}' +
      '.closet-swatch{display:inline-block;width:14px;height:14px;border-radius:50%;border:1px solid var(--line);vertical-align:-2px;margin-right:6px}' +
      '.closet-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}' +
      '.closet-wide{grid-column:1/-1}' +
      '.closet-search{flex:1 1 220px}.closet-sort{flex:0 1 200px}' +
      '.closet-err{color:var(--danger);font-weight:500}'));
  }

  const SORTS = [['last', 'Last worn'], ['most', 'Most worn'], ['least', 'Least worn'], ['idle', 'Longest idle'], ['new', 'Newest'], ['cpw', 'Cost per wear'], ['name', 'Name']];
  /* days without a wear before an item counts as not worn lately (Privacy and data sets it; 90 when unset) */
  const idleLimit = () => { const n = Math.round(Number((W.store.profile().settings || {}).unwornDays)); return isFinite(n) && n > 0 ? Math.min(365, Math.max(30, n)) : 90; };
  const statusList = () => [['unworn', 'Not worn ' + idleLimit() + '+ days'], ['wash', 'In the wash'], ['worn', 'Worn, wear again']];
  const LONG = { day: 'numeric', month: 'short', year: 'numeric' };

  const ago = (d) => { const n = W.daysBetween(d, W.today()); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 30 ? n + ' days ago' : W.fmtDate(d, LONG); };
  const times = (n) => n + (n === 1 ? ' time' : ' times');
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const safeLink = (s) => /^https?:\/\//i.test(s || '') ? s : '';

  /* one pass over the wear logs: id -> {n, last} */
  function wearStats() {
    const m = {};
    for (const l of W.store.all('wearlogs')) for (const id of (l.itemIds || [])) {
      const s = m[id] || (m[id] = { n: 0, last: null }); s.n++;
      if (l.date && (!s.last || l.date > s.last)) s.last = l.date;
    }
    return m;
  }

  /* disable the button and show a spinner while fn runs; plain message if it fails */
  async function run(btn, fn, failMsg) {
    if (btn.disabled) return;
    const sp = W.ui.spinner(); btn.disabled = true; btn.insertBefore(sp, btn.firstChild);
    try { await fn(); } catch (e) { console.error(e); W.ui.toast(failMsg || 'That did not work. Check your connection and try again.'); }
    finally { sp.remove(); btn.disabled = false; }
  }

  W.views.closet = {
    render(root, params) {
      params = params || {};
      const st = { q: '', sort: params.filter === 'unworn' ? 'idle' : 'last', tab: params.wishlist ? 'wishlist' : 'closet', cat: 'All', status: (params.filter === 'unworn' || params.filter === 'wash') ? params.filter : null };
      let open = null; /* {id, m, body, mode, busy} for the item modal */

      const lists = () => ({ closet: W.model.items(), wishlist: W.model.items({ wishlist: true }), archived: W.store.all('items').filter((i) => i.archived) });

      /* ---------- static shell (built once so the search box keeps focus) ---------- */
      const headSlot = h('div', {});
      const search = h('input', { type: 'search', placeholder: 'Name, colour or category', 'aria-label': 'Search by name, colour, fabric, category or occasion', autocomplete: 'off', oninput: () => { st.q = search.value; drawGrid(); } });
      const sortSel = h('select', { onchange: () => { st.sort = sortSel.value; drawGrid(); } }, SORTS.map((s) => h('option', { value: s[0], selected: s[0] === st.sort }, s[1])));
      const tabSlot = h('div', { class: 'row closet-chips', role: 'group', 'aria-label': 'Which list to show' });
      const catSlot = h('div', { class: 'row closet-chips', role: 'group', 'aria-label': 'Filter by category' });
      const statusSlot = h('div', { class: 'row closet-chips', role: 'group', 'aria-label': 'Filter by status' });
      const controls = h('div', { class: 'card' },
        h('div', { class: 'row', style: { alignItems: 'flex-end' } },
          h('div', { class: 'closet-search' }, W.ui.field('Search', search)),
          h('div', { class: 'closet-sort' }, W.ui.field('Sort by', sortSel))),
        tabSlot, catSlot, statusSlot);
      const summary = h('p', { class: 'muted small', role: 'status', 'aria-live': 'polite' });
      const gridSlot = h('div', { class: 'col' });
      root.appendChild(headSlot); root.appendChild(controls); root.appendChild(summary); root.appendChild(gridSlot);

      function drawHead(L) {
        const sub = plural(L.closet.length, 'item') + ' in your closet' + (L.wishlist.length ? ' · ' + L.wishlist.length + ' on your wishlist' : '');
        headSlot.textContent = '';
        headSlot.appendChild(W.ui.pageHead('My closet', sub, [
          W.ui.btn('Add item', () => W.go('add'), { primary: true, icon: 'plus' }),
          W.ui.btn('Ask the stylist', () => W.go('stylist'), { icon: 'spark' })]));
      }

      function drawChips(L) {
        if (st.tab === 'archived' && !L.archived.length) st.tab = 'closet';
        const setTab = (t) => { st.tab = t; st.cat = 'All'; refresh(); };
        tabSlot.textContent = '';
        tabSlot.appendChild(W.ui.chip('Closet (' + L.closet.length + ')', st.tab === 'closet', () => setTab('closet')));
        tabSlot.appendChild(W.ui.chip('Wishlist (' + L.wishlist.length + ')', st.tab === 'wishlist', () => setTab('wishlist')));
        if (L.archived.length) tabSlot.appendChild(W.ui.chip('Archived (' + L.archived.length + ')', st.tab === 'archived', () => setTab('archived')));

        const cur = L[st.tab];
        const cats = W.CATEGORIES.filter((c) => cur.some((i) => i.category === c));
        if (st.cat !== 'All' && !cats.includes(st.cat)) st.cat = 'All';
        catSlot.textContent = '';
        const count = (c) => (c === 'All' ? cur.length : cur.filter((i) => i.category === c).length);
        if (cats.length) ['All'].concat(cats).forEach((c) => catSlot.appendChild(W.ui.chip(c + ' (' + count(c) + ')', st.cat === c, () => { st.cat = c; refresh(); })));
        catSlot.style.display = cats.length ? '' : 'none';

        statusSlot.textContent = '';
        statusSlot.style.display = st.tab === 'closet' && cur.length ? '' : 'none';
        statusList().forEach((s) => statusSlot.appendChild(W.ui.chip(s[1], st.status === s[0], () => {
          st.status = st.status === s[0] ? null : s[0];
          /* the not-worn list reads longest idle first */
          if (st.status === 'unworn') { st.sort = 'idle'; sortSel.value = 'idle'; } else if (s[0] === 'unworn' && st.sort === 'idle') { st.sort = 'last'; sortSel.value = 'last'; }
          refresh(); })));
      }

      function clearFilters() { st.q = ''; search.value = ''; st.cat = 'All'; st.status = null; refresh(); }

      function drawGrid(L) {
        L = L || lists();
        const all = L[st.tab], stats = wearStats(), today = W.today(), limit = idleLimit();
        const info = (i) => { const s = stats[i.id] || { n: 0, last: null };
          return { n: s.n, last: s.last, idle: Math.max(0, W.daysBetween(s.last || W.ymd(new Date(i.createdAt || Date.now())), today)), cpw: i.price && s.n ? i.price / s.n : null }; };
        const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
        let rows = all.map((i) => ({ i, s: info(i), wash: W.model.laundry(i) })).filter((r) => {
          const i = r.i;
          if (st.cat !== 'All' && i.category !== st.cat) return false;
          if (st.tab === 'closet') {
            if (st.status === 'unworn' && r.s.idle < limit) return false;
            if (st.status === 'wash' && r.wash !== 'wash') return false;
            if (st.status === 'worn' && r.wash !== 'worn') return false;
          }
          if (!words.length) return true;
          const hay = [i.name, i.color, i.fabric, i.category, (i.occasion || []).join(' ')].join(' ').toLowerCase();
          return words.every((w) => hay.includes(w));
        });
        const byName = (a, b) => String(a.i.name || '').localeCompare(String(b.i.name || ''));
        const cmp = {
          last: (a, b) => (a.s.last === b.s.last ? byName(a, b) : !a.s.last ? 1 : !b.s.last ? -1 : a.s.last < b.s.last ? 1 : -1),
          most: (a, b) => b.s.n - a.s.n || byName(a, b),
          least: (a, b) => a.s.n - b.s.n || byName(a, b),
          idle: (a, b) => b.s.idle - a.s.idle || byName(a, b),
          new: (a, b) => (b.i.createdAt || 0) - (a.i.createdAt || 0),
          cpw: (a, b) => (a.s.cpw == null ? (b.s.cpw == null ? byName(a, b) : 1) : b.s.cpw == null ? -1 : a.s.cpw - b.s.cpw),
          name: byName
        };
        rows.sort(cmp[st.sort] || cmp.last);

        gridSlot.textContent = '';
        summary.textContent = all.length ? 'Showing ' + rows.length + ' of ' + all.length : '';
        if (!all.length) {
          gridSlot.appendChild(st.tab === 'wishlist'
            ? W.ui.empty('Nothing on your wishlist yet. Save pieces you are thinking of buying and see how they fit with what you own.', W.ui.btn('Add a wishlist item', () => W.go('add', { wishlist: true }), { primary: true, icon: 'plus' }))
            : W.ui.empty('No items in your closet yet. Add a piece with a photo or by hand and it will show up here.', W.ui.btn('Add item', () => W.go('add'), { primary: true, icon: 'plus' })));
          return;
        }
        if (!rows.length) { gridSlot.appendChild(W.ui.empty('No items match these filters.', W.ui.btn('Clear filters', clearFilters))); return; }

        const grid = h('div', { class: 'grid tiles' });
        rows.forEach((r) => {
          const i = r.i, stale = st.tab === 'closet' && r.s.idle >= limit;
          let line;
          if (st.tab === 'wishlist') line = i.price != null ? 'Wishlist · ' + W.ui.money(i.price) : 'Wishlist';
          else line = r.s.n ? 'Worn ' + times(r.s.n) + ' · last worn ' + ago(r.s.last) : 'Never worn · added ' + ago(W.ymd(new Date(i.createdAt || Date.now())));
          const badges = [];
          if (stale || (st.tab === 'closet' && (st.status === 'unworn' || st.sort === 'idle'))) badges.push(h('span', { class: 'badge' + (stale ? ' badge-warn' : '') }, plural(r.s.idle, 'day') + ' idle'));
          if (st.tab !== 'wishlist' && r.wash === 'wash') badges.push(h('span', { class: 'badge badge-warn' }, 'In the wash'));
          if (st.tab !== 'wishlist' && r.wash === 'worn') badges.push(h('span', { class: 'badge' }, 'Worn, wear again'));
          grid.appendChild(h('button', { type: 'button', class: 'tile closet-tile', onclick: () => openItem(i.id) },
            W.ui.thumb(i, null, stale ? 'warn' : ''),
            h('div', { class: 'meta' },
              h('span', { class: 'closet-name' }, i.name || 'Unnamed item'),
              h('span', { class: 'muted small' }, i.category || 'Other'),
              h('span', { class: 'muted small' }, line),
              badges.length ? h('span', { class: 'row', style: { gap: '4px', marginTop: '4px' } }, badges) : null)));
        });
        gridSlot.appendChild(grid);
      }

      function refresh() {
        const L = lists(), total = L.closet.length + L.wishlist.length + L.archived.length;
        drawHead(L);
        if (!total) {
          controls.style.display = 'none'; summary.textContent = ''; gridSlot.textContent = '';
          gridSlot.appendChild(W.ui.empty('Your closet is empty. Add your first piece with a photo or by hand. Once it is here you can track wears, plan outfits and try things on.',
            W.ui.btn('Add your first item', () => W.go('add'), { primary: true, icon: 'plus' })));
          return;
        }
        controls.style.display = '';
        drawChips(L); drawGrid(L);
      }

      /* ---------- item modal ---------- */
      function openItem(id) {
        const item = W.store.get('items', id); if (!item) return;
        if (open) open.m.close();
        const body = h('div', { class: 'col' });
        const m = W.ui.modal({ title: item.name || 'Item', body, onClose: () => { if (open && open.m === m) open = null; } });
        open = { id, m, body, mode: 'view', busy: false };
        renderModal();
      }

      function renderModal() {
        if (!open) return;
        const item = W.store.get('items', open.id);
        if (!item) { open.m.close(); return; }
        const t = open.m.el.querySelector('h2'); if (t) t.textContent = open.mode === 'edit' ? 'Edit item' : (item.name || 'Item');
        open.body.textContent = '';
        open.body.appendChild(open.mode === 'edit' ? editForm(item) : detail(item));
      }

      /* run a store action from the modal without the modal redrawing under the button */
      async function act(btn, fn, failMsg) {
        const mine = open; if (!mine) return;
        mine.busy = true;
        await run(btn, fn, failMsg);
        mine.busy = false;
        if (open === mine) { renderModal(); const b = mine.body.querySelector('.actions button'); if (b) b.focus(); }
      }

      function detail(item) {
        const id = item.id, n = W.model.wearCount(id), last = W.model.lastWorn(id), cpw = W.model.costPerWear(item), wash = W.model.laundry(item);
        const none = () => h('span', { class: 'muted' }, 'Not set');
        const val = (v) => (v == null || v === '' || (Array.isArray(v) && !v.length)) ? none() : (Array.isArray(v) ? v.join(', ') : String(v));
        const link = safeLink(item.link);
        const rows = [
          ['Category', val(item.category)],
          ['Colour', [h('span', { class: 'closet-swatch', style: { background: W.ui.safeHex(item.colorHex) } }), item.color || W.ui.safeHex(item.colorHex)]],
          ['Pattern', val(item.pattern)], ['Fabric', val(item.fabric)], ['Size', val(item.size)],
          ['Price', item.price != null ? W.ui.money(item.price) : none()],
          ['Season', val(item.season)], ['Occasion', val(item.occasion)],
          ['Laundry', W.noWash(item.category) ? 'Does not need washing' : (wash === 'wash' ? 'In the wash' : wash === 'worn' ? 'Worn, can wear again (' + (item.wearsSinceWash || 0) + ' of ' + W.model.wearsBeforeWash(item) + ' wears)' : 'Clean') + ' · washes after ' + plural(W.model.wearsBeforeWash(item), 'wear')],
          ['Link', link ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, link) : val(item.link)],
          ['Notes', val(item.notes)],
          ['Added', item.createdAt ? W.fmtDate(W.ymd(new Date(item.createdAt)), LONG) : none()]
        ];
        const stat = (label, value, hint) => h('div', {}, h('span', { class: 'muted small' }, label), h('span', { class: 'stat' }, value), hint ? h('span', { class: 'muted small' }, hint) : null);
        const dates = W.store.all('wearlogs').filter((l) => (l.itemIds || []).includes(id) && l.date).map((l) => l.date).sort().reverse();

        const actions = h('div', { class: 'actions' });
        const add = (label, fn, opts) => { const b = W.ui.btn(label, () => fn(b), opts); actions.appendChild(b); return b; };
        if (!item.wishlist && !item.archived) add('Wore it today', (b) => act(b, async () => { await W.model.logWear([id]); W.ui.toast('Logged a wear for today.'); }, 'Could not log the wear. Check your connection and try again.'), { primary: true, icon: 'check' });
        if (item.wishlist && !item.archived) add('Move to closet', (b) => act(b, async () => { await W.store.patch('items', id, { wishlist: false }); W.ui.toast('Moved to your closet.'); }), { primary: true, icon: 'hanger' });
        if (!item.wishlist && wash !== 'clean') add('Mark washed', (b) => act(b, async () => { await W.model.markWashed([id]); W.ui.toast('Marked as clean.'); }), { icon: 'drop' });
        if (!item.archived) add('Try on', () => { open.m.close(); W.go('tryon', { itemIds: [id] }); }, { icon: 'body' });
        add('Edit', () => { open.mode = 'edit'; renderModal(); }, { icon: 'edit' });
        if (item.archived) add('Restore', (b) => act(b, async () => { await W.store.patch('items', id, { archived: false }); W.ui.toast('Back in your ' + (item.wishlist ? 'wishlist' : 'closet') + '.'); }), { icon: 'rotate' });
        else add('Archive', (b) => act(b, async () => { await W.store.patch('items', id, { archived: true }); W.ui.toast('Archived. Find it under Archived in My closet.'); }));
        add('Delete', (b) => removeItem(b, item), { icon: 'trash', cls: 'btn-danger' });

        return h('div', { class: 'col' },
          W.ui.thumb(item, null, 'closet-hero'),
          (item.wishlist || item.archived) ? h('div', { class: 'row' }, item.wishlist ? h('span', { class: 'badge' }, 'Wishlist') : null, item.archived ? h('span', { class: 'badge' }, 'Archived') : null) : null,
          h('div', { class: 'closet-stats' },
            stat('Wear count', String(n)),
            stat('Last worn', last ? ago(last) : 'Never'),
            stat('Days idle', String(W.model.idleDays(item)), last ? null : 'since you added it'),
            stat('Cost per wear', cpw != null ? W.ui.money(cpw) : 'Not yet', cpw != null ? null : (item.price ? 'Shows after the first wear' : 'Add a price to see this'))),
          h('dl', { class: 'closet-dl' }, rows.map((r) => [h('dt', {}, r[0]), h('dd', {}, r[1])])),
          h('div', { class: 'col', style: { gap: '6px' } },
            h('h3', {}, 'Wear history'),
            dates.length
              ? [h('div', { class: 'row', style: { gap: '6px' } }, dates.slice(0, 10).map((d) => h('span', { class: 'badge' }, W.fmtDate(d, LONG)))),
                 dates.length > 10 ? h('p', { class: 'muted small' }, 'Showing the latest 10 of ' + dates.length + ' wears.') : null]
              : h('p', { class: 'muted' }, item.wishlist ? 'Wishlist items have no wears yet.' : 'No wears logged yet. Use "Wore it today" when you wear it.')),
          actions);
      }

      async function removeItem(btn, item) {
        const mine = open;
        const uses = (coll) => W.store.all(coll).filter((d) => (d.itemIds || []).includes(item.id)).length;
        const logs = uses('wearlogs'), outfits = uses('outfits'), plans = uses('plans');
        const used = [logs ? plural(logs, 'wear log') : '', outfits ? plural(outfits, 'saved outfit') : '', plans ? plural(plans, 'plan') : ''].filter(Boolean);
        const ok = await W.ui.confirm('Delete this item?', '"' + (item.name || 'This item') + '" and its photo will be removed for good. ' +
          (used.length ? 'It is in ' + used.join(', ').replace(/, ([^,]*)$/, ' and $1') + '. It will be taken out of each one, and a log, outfit or plan with nothing else in it is removed too. '
            : 'It is not in any wear log or saved outfit. ') +
          'If you might want it back, archive it instead.', 'Delete');
        if (!ok || open !== mine) return;
        mine.busy = true;
        await run(btn, async () => {
          if (item.photo) await W.img.remove(item.photo);
          await W.store.remove('items', item.id);
          mine.m.close(); W.ui.toast('Item deleted.');
        }, 'Could not delete the item. Check your connection and try again.');
        mine.busy = false;
      }

      function editForm(item) {
        const id = item.id;
        const f = { season: (item.season || []).filter((s) => W.SEASONS.includes(s)), occasion: (item.occasion || []).filter((o) => W.OCCASIONS.includes(o)) };
        const text = (v, attrs) => h('input', Object.assign({ type: 'text', value: v == null ? '' : String(v) }, attrs || {}));
        const name = text(item.name, { maxlength: 80, required: true });
        const cat = h('select', {}, W.CATEGORIES.map((c) => h('option', { value: c, selected: c === (W.CATEGORIES.includes(item.category) ? item.category : 'Other') }, c)));
        const color = text(item.color, { maxlength: 30, placeholder: 'For example navy' });
        const hex = h('input', { type: 'color', value: W.ui.safeHex(item.colorHex).toLowerCase() });
        const pattern = text(item.pattern, { maxlength: 40, placeholder: 'Plain, striped, checked' });
        const fabric = text(item.fabric, { maxlength: 40, placeholder: 'Cotton, wool, linen' });
        const size = text(item.size, { maxlength: 20 });
        const price = h('input', { type: 'number', min: '0', step: 'any', inputmode: 'decimal', value: item.price == null ? '' : String(item.price) });
        const wbw = h('input', { type: 'number', min: '1', max: '99', step: '1', inputmode: 'numeric', value: item.wearsBeforeWash == null ? '' : String(item.wearsBeforeWash), placeholder: 'Default: ' + (W.WEARS_BEFORE_WASH && W.WEARS_BEFORE_WASH[item.category] || 1) });
        const link = h('input', { type: 'url', value: item.link || '', placeholder: 'https://', maxlength: 500 });
        const notes = h('textarea', { maxlength: 600 }); notes.value = item.notes || '';
        const err = h('p', { class: 'closet-err small', role: 'alert' });

        const chipSet = (label, options, picked) => h('div', { class: 'col closet-wide', style: { gap: '6px' } },
          h('span', { class: 'muted small strong' }, label),
          h('div', { class: 'row closet-chips', role: 'group', 'aria-label': label }, options.map((o) => W.ui.chip(o, picked.includes(o), (e) => {
            const k = picked.indexOf(o); if (k >= 0) picked.splice(k, 1); else picked.push(o);
            e.currentTarget.setAttribute('aria-pressed', k >= 0 ? 'false' : 'true'); }))));

        /* photo row: changes are saved straight away */
        const photoRow = h('div', { class: 'row closet-wide' });
        const drawPhoto = () => {
          const cur = W.store.get('items', id) || item;
          photoRow.textContent = '';
          photoRow.appendChild(W.ui.thumb(cur, 88));
          const rep = W.ui.btn(cur.photo ? 'Replace photo' : 'Add photo', async () => {
            const files = await W.ui.pickFiles({ accept: 'image/*' }); if (!files.length) return;
            await run(rep, async () => {
              const ref = await W.img.save(files[0], 900);
              const before = W.store.get('items', id); if (!before) return;
              await W.store.patch('items', id, { photo: ref });
              if (before.photo && before.photo !== ref) await W.img.remove(before.photo);
              W.ui.toast('Photo saved.');
            }, 'Could not use that photo. Try a different image file.');
            drawPhoto();
          }, { icon: 'cam' });
          photoRow.appendChild(rep);
          if (cur.photo) {
            const rm = W.ui.btn('Remove photo', () => run(rm, async () => {
              await W.store.patch('items', id, { photo: null }); await W.img.remove(cur.photo);
            }, 'Could not remove the photo. Try again.').then(drawPhoto));
            photoRow.appendChild(rm);
          }
        };
        drawPhoto();

        const save = W.ui.btn('Save changes', async () => {
          err.textContent = '';
          const nm = name.value.trim();
          if (!nm) { err.textContent = 'Give the item a name.'; name.focus(); return; }
          let p = null;
          if (price.value.trim() !== '') { p = Number(price.value); if (!isFinite(p) || p < 0) { err.textContent = 'Price must be a number, 0 or more. Leave it empty if you do not know it.'; price.focus(); return; } }
          let w = null;
          if (wbw.value.trim() !== '') { w = Number(wbw.value); if (!Number.isInteger(w) || w < 1 || w > 99) { err.textContent = 'Wears before wash must be a whole number from 1 to 99, or empty for the default.'; wbw.focus(); return; } }
          const ln = link.value.trim();
          if (ln && !safeLink(ln)) { err.textContent = 'The link must start with http:// or https://.'; link.focus(); return; }
          const mine = open;
          await run(save, async () => {
            await W.store.patch('items', id, { name: nm, category: W.CATEGORIES.includes(cat.value) ? cat.value : 'Other', color: color.value.trim(), colorHex: W.ui.safeHex(hex.value).toUpperCase(),
              pattern: pattern.value.trim(), fabric: fabric.value.trim(), size: size.value.trim(), price: p, wearsBeforeWash: w, link: ln, notes: notes.value.trim(),
              season: W.SEASONS.filter((s) => f.season.includes(s)), occasion: W.OCCASIONS.filter((o) => f.occasion.includes(o)) });
            W.ui.toast('Changes saved.');
            if (open === mine) { mine.mode = 'view'; renderModal(); }
          }, 'Could not save your changes. Check your connection and try again.');
        }, { primary: true, icon: 'check' });

        const wide = (el) => { el.classList.add('closet-wide'); return el; };
        return h('div', { class: 'col' },
          h('div', { class: 'closet-form' },
            photoRow,
            wide(W.ui.field('Name', name)),
            W.ui.field('Category', cat),
            W.ui.field('Colour name', color),
            W.ui.field('Colour', hex),
            W.ui.field('Pattern', pattern),
            W.ui.field('Fabric', fabric),
            W.ui.field('Size', size),
            W.ui.field('Price', price),
            W.ui.field('Wears before wash', wbw),
            chipSet('Season', W.SEASONS, f.season),
            chipSet('Occasion', W.OCCASIONS, f.occasion),
            wide(W.ui.field('Shop link', link)),
            wide(W.ui.field('Notes', notes))),
          err,
          h('div', { class: 'actions' }, save, W.ui.btn('Cancel', () => { if (open) { open.mode = 'view'; renderModal(); } })));
      }

      /* ---------- go ---------- */
      refresh();
      const off = W.store.on((coll) => {
        if (coll !== 'items' && coll !== 'wearlogs' && coll !== 'profile') return;
        refresh();
        if (!open) return;
        if (!W.store.get('items', open.id)) { if (!open.busy) open.m.close(); return; }
        if (open.mode === 'view' && !open.busy) renderModal();
      });
      return () => { off(); if (open) open.m.close(); };
    }
  };
})();
