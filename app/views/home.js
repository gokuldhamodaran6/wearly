/* Wearly home dashboard. Everything on this screen is computed from the store. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;

  if (!document.getElementById('home-style')) {
    document.head.appendChild(h('style', { id: 'home-style' },
      '.home-stat{text-align:left;font:inherit;color:inherit;gap:6px}' +
      'button.home-stat{cursor:pointer}button.home-stat:hover{border-color:var(--brand)}' +
      'button.home-stat:focus-visible,.home-link:focus-visible,.home-step:focus-visible{outline:2px solid var(--brand);outline-offset:2px}' +
      '.home-link{display:inline-flex;align-items:center;gap:4px;min-height:44px;font-weight:600;text-decoration:none;background:none;border:0;padding:0;cursor:pointer;color:var(--brand)}' +
      '.home-step{display:flex;align-items:center;gap:14px;width:100%;min-height:64px;padding:12px 16px;border-radius:14px;border:1px solid var(--line);background:var(--card);text-align:left;cursor:pointer;font-weight:600}' +
      '.home-step:hover{border-color:var(--brand)}' +
      '.home-num{flex:none;width:32px;height:32px;border-radius:50%;background:var(--brand-t);color:var(--brand);display:flex;align-items:center;justify-content:center;font-weight:700}' +
      '.home-catrow{display:grid;grid-template-columns:minmax(84px,34%) 1fr 32px;gap:10px;align-items:center;min-height:28px}' +
      '.home-catrow .bar{height:10px;border-radius:5px}' +
      '.home-grow{flex:1;min-width:0}.home-clip{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.home-photo{width:100%;max-height:240px;object-fit:cover;border-radius:12px;display:block}' +
      '.home-stars{display:inline-flex;gap:2px;color:var(--brand)}.home-stars .off{color:var(--line)}' +
      '.home-quote{overflow-wrap:anywhere}' +
      '.home-sm{min-height:44px;padding:0 12px;font-size:13px}' +
      '.home-note{display:flex;gap:10px;align-items:flex-start}.home-note>svg{flex:none;margin-top:2px}'));
  }

  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const link = (label, fn) => h('button', { type: 'button', class: 'home-link', onclick: fn }, label, W.ui.icon('next', 16));
  const cardHead = (title, action) => h('div', { class: 'row spread' }, h('h2', {}, title), action || null);
  const stamp = (d) => d.updatedAt || d.createdAt || 0;
  /* days without a wear before an item counts as "not worn for a long time" (Privacy and data sets it; 90 when unset) */
  const idleLimit = () => { const n = Math.round(Number((W.store.profile().settings || {}).unwornDays)); return isFinite(n) && n > 0 ? Math.min(365, Math.max(30, n)) : 90; };
  const monthKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

  function greeting() {
    const hr = new Date().getHours();
    const part = hr < 5 ? 'Good evening' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    const name = String((W.store.profile().name || '')).trim();
    return name ? part + ', ' + name : part;
  }

  function stat(value, label, sub, onclick) {
    const kids = [h('span', { class: 'stat' }, String(value)), h('span', { class: 'strong' }, label), h('span', { class: 'muted small' }, sub)];
    return onclick ? h('button', { type: 'button', class: 'card home-stat', onclick }, kids) : h('div', { class: 'card home-stat' }, kids);
  }

  function thumbs(items, size) {
    return h('div', { class: 'row' }, items.map((it) => { const t = W.ui.thumb(it, size || 56); t.setAttribute('title', it.name || it.category || ''); return t; }));
  }

  function itemRow(item, detail, action) {
    return h('div', { class: 'list-row' }, W.ui.thumb(item, 48),
      h('div', { class: 'col home-grow', style: { gap: '0' } }, h('span', { class: 'strong home-clip' }, item.name || item.category || 'Item'), h('span', { class: 'muted small' }, detail)),
      action || null);
  }

  function stars(n) {
    const box = h('span', { class: 'home-stars', role: 'img', 'aria-label': n + ' out of 5 stars' });
    for (let i = 1; i <= 5; i++) { const s = W.ui.icon('star', 16); if (i <= n) s.firstChild.setAttribute('fill', 'currentColor'); else s.setAttribute('class', 'off'); box.appendChild(s); }
    return box;
  }

  /* ---------- sections ---------- */
  function onboarding() {
    const step = (n, label, hint, fn) => h('button', { type: 'button', class: 'home-step', onclick: fn },
      h('span', { class: 'home-num', 'aria-hidden': 'true' }, String(n)),
      h('span', { class: 'col home-grow', style: { gap: '0' } }, h('span', {}, label), h('span', { class: 'muted small', style: { fontWeight: '400' } }, hint)),
      W.ui.icon('next', 18));
    return h('div', { class: 'card' },
      h('h2', {}, 'Welcome to Wearly'),
      h('p', { class: 'muted' }, 'Your closet is empty. Three steps get you going, in any order.'),
      h('div', { class: 'col' },
        step(1, 'Add your clothes', 'Take a photo or fill in the details by hand.', () => W.go('add')),
        step(2, 'Add your photo and measurements', 'Your photo sits beside every outfit; measurements give fit notes.', () => W.go('tryon', { tab: 'body' })),
        step(3, 'Log what you wear', 'Wear history powers the stats on this page.', () => W.go('wear'))),
      h('div', { class: 'home-note muted small' }, W.ui.icon('lock', 16),
        h('span', {}, 'Your closet, measurements and photos stay private to you. Only outfits you choose to share can be seen by others.')),
      h('div', { class: 'row' }, link('Privacy settings', () => W.go('settings'))));
  }

  function statCards(items) {
    const today = W.today();
    const cats = new Set(items.map((i) => i.category)).size;
    const plans = W.store.all('plans').filter((p) => { if (!p.date) return false; const d = W.daysBetween(today, p.date); return d >= 0 && d < 7; }).length;
    const limit = idleLimit(), idle = W.model.unworn(limit).length;
    const wash = items.filter((i) => W.model.laundry(i) === 'wash').length;
    return h('div', { class: 'grid cols-4' },
      stat(items.length, items.length === 1 ? 'Item in closet' : 'Items in closet', plural(cats, 'category', 'categories') + ' used'),
      stat(W.store.all('outfits').length, 'Saved outfits', plural(plans, 'plan') + ' in the next 7 days'),
      stat(idle, 'Not worn in ' + limit + '+ days', idle ? 'Tap to see them' : 'Nothing sitting idle', () => W.go('closet', { filter: 'unworn' })),
      stat(wash, 'In the wash', wash ? 'Tap to see them' : 'Laundry basket is empty', () => W.go('closet', { filter: 'wash' })));
  }

  function todayCard() {
    const today = W.today();
    const card = h('div', { class: 'card' });
    const logs = W.store.all('wearlogs').filter((l) => l.date === today).sort((a, b) => stamp(b) - stamp(a));
    const byIds = (ids) => (ids || []).map((id) => W.store.get('items', id)).filter(Boolean);
    if (logs.length) {
      const log = logs[0], worn = byIds(log.itemIds), src = W.img.url(log.photo);
      card.appendChild(cardHead('Today', h('span', { class: 'badge badge-ok' }, 'Logged')));
      if (src) card.appendChild(h('img', { class: 'home-photo', src, alt: 'Photo of what you wore today' }));
      if (worn.length) card.appendChild(thumbs(worn));
      card.appendChild(h('p', { class: 'muted' }, worn.length ? 'You logged ' + plural(worn.length, 'item') + ' today.' : 'You logged today.'));
      if (log.note) card.appendChild(h('p', { class: 'home-quote' }, String(log.note)));
      card.appendChild(h('div', { class: 'row' }, link(logs.length > 1 ? 'See all ' + logs.length + ' logs from today' : 'Wear history', () => W.go('wear'))));
      return card;
    }
    const plan = W.store.all('plans').filter((p) => p.date === today).sort((a, b) => stamp(b) - stamp(a))[0];
    if (plan) {
      const outfit = plan.outfitId ? W.store.get('outfits', plan.outfitId) : null;
      let planned = byIds(plan.itemIds);
      if (!planned.length && outfit) planned = W.model.outfitItems(outfit);
      const ids = planned.map((i) => i.id);
      card.appendChild(cardHead('Today', h('span', { class: 'badge' }, 'Planned')));
      card.appendChild(h('p', { class: 'strong' }, String(plan.label || (outfit && outfit.name) || 'Planned outfit')));
      if (planned.length) {
        card.appendChild(thumbs(planned));
        card.appendChild(h('div', { class: 'row' },
          W.ui.btn('Wore this', () => W.go('wear', { itemIds: ids }), { primary: true, icon: 'check' }),
          W.ui.btn('Try on', () => W.go('tryon', { itemIds: ids }), { icon: 'body' })));
      } else {
        card.appendChild(W.ui.empty('The items in this plan are no longer in your closet.', W.ui.btn('Open planner', () => W.go('planner'), { icon: 'cal' })));
      }
      return card;
    }
    card.appendChild(cardHead('Today'));
    card.appendChild(W.ui.empty('What are you wearing today?', W.ui.btn('Log today’s outfit', () => W.go('wear'), { primary: true, icon: 'check' })));
    return card;
  }

  function idleCard() {
    const limit = idleLimit(), list = W.model.unworn(limit);
    const card = h('div', { class: 'card' }, cardHead('Not worn for a long time', list.length ? link('See all', () => W.go('closet', { filter: 'unworn' })) : null));
    if (!list.length) { card.appendChild(W.ui.empty('Everything in your closet was worn or added in the last ' + limit + ' days.', W.ui.btn('Open closet', () => W.go('closet'), { icon: 'hanger' }))); return card; }
    const rows = h('div', {});
    list.slice(0, 5).forEach((it) => {
      const days = W.model.idleDays(it);
      const detail = W.model.lastWorn(it.id) ? 'Last worn ' + plural(days, 'day') + ' ago' : 'Never worn, added ' + plural(days, 'day') + ' ago';
      rows.appendChild(itemRow(it, detail, W.ui.btn('Style it', () => W.go('stylist', { itemIds: [it.id] }), { cls: 'home-sm', icon: 'spark', aria: 'Style ' + (it.name || it.category || 'this item') })));
    });
    card.appendChild(rows);
    return card;
  }

  function ownCard(items) {
    const card = h('div', { class: 'card' }, cardHead('What you own'));
    const counts = {};
    items.forEach((i) => { const c = W.CATEGORIES.includes(i.category) ? i.category : 'Other'; counts[c] = (counts[c] || 0) + 1; });
    const rows = Object.keys(counts).map((c) => [c, counts[c]]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!rows.length) { card.appendChild(W.ui.empty('No clothes in your closet yet.', W.ui.btn('Add clothes', () => W.go('add'), { primary: true, icon: 'plus' }))); return card; }
    const max = rows[0][1];
    card.appendChild(h('div', { class: 'col', style: { gap: '6px' } }, rows.map((r) => h('div', { class: 'home-catrow' },
      h('span', { class: 'small home-clip' }, r[0]),
      h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: Math.max(4, Math.round(r[1] / max * 100)) + '%' } })),
      h('span', { class: 'small strong', style: { textAlign: 'right' } }, String(r[1]))))));
    return card;
  }

  function mostWornCard(items) {
    const card = h('div', { class: 'card' }, cardHead('Most worn'));
    const top = items.map((i) => [i, W.model.wearCount(i.id)]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (!top.length) { card.appendChild(W.ui.empty('Log what you wear to see your most worn pieces.', W.ui.btn('Log a wear', () => W.go('wear'), { icon: 'check' }))); return card; }
    card.appendChild(h('div', {}, top.map((r) => itemRow(r[0], r[0].category || '', h('span', { class: 'badge' }, plural(r[1], 'wear'))))));
    return card;
  }

  function valueCard(items) {
    const card = h('div', { class: 'card' }, cardHead('Best value'));
    const top = items.map((i) => [i, W.model.costPerWear(i)]).filter((r) => r[1] != null && isFinite(r[1])).sort((a, b) => a[1] - b[1]).slice(0, 3);
    if (!top.length) { card.appendChild(W.ui.empty('Add a price to your items and log wears to see cost per wear.', W.ui.btn('Open closet', () => W.go('closet'), { icon: 'hanger' }))); return card; }
    card.appendChild(h('div', {}, top.map((r) => itemRow(r[0], 'Paid ' + W.ui.money(r[0].price) + ', worn ' + plural(W.model.wearCount(r[0].id), 'time'),
      h('span', { class: 'badge badge-ok' }, W.ui.money(r[1]) + ' per wear')))));
    return card;
  }

  function goalsCard() {
    const now = new Date(), months = [monthKey(now), monthKey(new Date(now.getFullYear(), now.getMonth() + 1, 1))];
    const goals = W.store.all('goals').filter((g) => months.includes(g.month)).sort((a, b) => months.indexOf(a.month) - months.indexOf(b.month) || stamp(a) - stamp(b));
    const card = h('div', { class: 'card' }, cardHead('Goals this month and next', link('Planner', () => W.go('planner'))));
    if (!goals.length) { card.appendChild(W.ui.empty('No goals for this month or next.', W.ui.btn('Set a goal', () => W.go('planner'), { icon: 'target' }))); return card; }
    card.appendChild(h('div', { class: 'col' }, goals.map((g) => {
      const target = Math.max(0, Number(g.target) || 0), prog = Math.max(0, Number(g.progress) || 0);
      const done = !!g.done || (target > 0 && prog >= target);
      const pct = done ? 100 : (target > 0 ? Math.min(100, Math.round(prog / target * 100)) : 0);
      const when = W.parseYmd(g.month + '-01').toLocaleDateString(undefined, { month: 'long' });
      return h('div', { class: 'col', style: { gap: '6px' } },
        h('div', { class: 'row spread' }, h('span', { class: 'strong home-quote' }, String(g.title || 'Goal')),
          done ? h('span', { class: 'badge badge-ok' }, 'Done') : h('span', { class: 'muted small' }, target > 0 ? prog + ' of ' + target : 'Not started')),
        h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), 'aria-label': String(g.title || 'Goal') }, h('i', { style: { width: pct + '%' } })),
        h('span', { class: 'muted small' }, when));
    })));
    return card;
  }

  function friendsCard(fb) {
    const card = h('div', { class: 'card' }, cardHead('From friends', link('Trips and sharing', () => W.go('trips'))));
    const mine = W.store.all('shares').filter((s) => s.ownerId === W.uid);
    if (!mine.length) { card.appendChild(W.ui.empty('Share a trip or an outfit to get ratings and suggestions from friends.', W.ui.btn('Open trips', () => W.go('trips'), { icon: 'users' }))); return card; }
    const byId = {}; mine.forEach((s) => { byId[s.id] = s; });
    const list = W.store.all('feedback').filter((f) => byId[f.shareId] && f.uid !== W.uid).sort((a, b) => stamp(b) - stamp(a));
    if (fb.loading && !list.length) { card.appendChild(W.ui.spinner('Checking for new feedback')); return card; }
    if (!list.length) { card.appendChild(W.ui.empty('No feedback yet on your ' + plural(mine.length, 'share') + '.', W.ui.btn('Manage shares', () => W.go('trips'), { icon: 'link' }))); return card; }
    const rows = h('div', {});
    list.slice(0, 3).forEach((f) => {
      const share = byId[f.shareId], outfit = (share.outfits || [])[f.outfitIdx];
      const who = (fb.names[f.uid] && String(fb.names[f.uid])) || 'A friend';
      const n = Math.round(Number(f.stars)), text = String(f.text || '').trim();
      const where = [share.title, outfit && outfit.label].filter(Boolean).map(String).join(' / ');
      const verb = f.type === 'suggestion' ? 'suggested' : f.type === 'question' ? 'asked' : 'rated';
      rows.appendChild(h('div', { class: 'list-row', style: { alignItems: 'flex-start' } },
        h('div', { class: 'col home-grow', style: { gap: '4px' } },
          h('div', { class: 'row', style: { gap: '8px' } }, h('span', { class: 'strong' }, who + ' ' + verb), n >= 1 && n <= 5 ? stars(n) : null,
            f.type !== 'rating' && f.status === 'open' ? h('span', { class: 'badge badge-warn' }, 'Open') : null),
          text ? h('p', { class: 'home-quote' }, text.length > 160 ? text.slice(0, 157) + '...' : text) : null,
          h('span', { class: 'muted small home-quote' }, (where ? where + ', ' : '') + (stamp(f) ? W.fmtDate(W.ymd(new Date(stamp(f)))) : '')))));
    });
    card.appendChild(rows);
    if (list.length > 3) card.appendChild(h('p', { class: 'muted small' }, plural(list.length - 3, 'more response') + ' in trips.'));
    return card;
  }

  function laundryCard(items) {
    const washable = items.filter((i) => !W.noWash(i.category));
    const wash = washable.filter((i) => W.model.laundry(i) === 'wash').length;
    const worn = washable.filter((i) => W.model.laundry(i) === 'worn').length;
    let line;
    if (!washable.length) line = 'Nothing in your closet needs washing.';
    else if (!wash && !worn) line = 'All ' + plural(washable.length, 'washable item') + ' are clean.';
    else line = [wash ? plural(wash, 'item') + (wash === 1 ? ' is' : ' are') + ' waiting for a wash' : '', worn ? plural(worn, 'item') + (worn === 1 ? ' has' : ' have') + ' been worn and can go again' : ''].filter(Boolean).join(', ') +
      '. ' + plural(washable.length - wash - worn, 'item') + ' clean.';
    return h('div', { class: 'card' }, h('div', { class: 'row spread' },
      h('div', { class: 'home-note', style: { flex: '1 1 240px', minWidth: '0' } }, W.ui.icon('drop', 20), h('span', {}, h('span', { class: 'strong' }, 'Laundry: '), line)),
      link(wash ? 'Mark as washed' : 'Wear and laundry', () => W.go('wear'))));
  }

  /* ---------- view ---------- */
  W.views.home = {
    render(root) {
      let dead = false, queued = false;
      const fb = { loading: true, names: {} };

      const draw = () => {
        if (dead) return;
        root.textContent = '';
        const all = W.store.all('items'), items = W.model.items();
        const sub = W.fmtDate(W.today(), { weekday: 'long', day: 'numeric', month: 'long' });
        root.appendChild(W.ui.pageHead(greeting(), sub, all.length ? [W.ui.btn('Add item', () => W.go('add'), { primary: true, icon: 'plus' })] : []));
        if (!all.length) { root.appendChild(onboarding()); return; }
        root.appendChild(statCards(items));
        root.appendChild(h('div', { class: 'grid cols-auto' }, todayCard(), idleCard(), ownCard(items), mostWornCard(items), valueCard(items), goalsCard(), friendsCard(fb)));
        root.appendChild(laundryCard(items));
      };
      /* several store writes can land together (logging a wear patches every item): redraw once per frame */
      const schedule = () => { if (queued || dead) return; queued = true; const run = () => { queued = false; draw(); };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else setTimeout(run, 0); };

      draw();
      const off = W.store.on(schedule);

      /* shared feedback is fetched after first paint; the card shows a spinner until it lands */
      (async () => {
        try { await W.store.refresh('feedback'); } catch (e) { console.error(e); }
        if (dead) return;
        fb.loading = false; schedule();
        try {
          const own = new Set(W.store.all('shares').filter((s) => s.ownerId === W.uid).map((s) => s.id));
          const ids = Array.from(new Set(W.store.all('feedback').filter((f) => own.has(f.shareId) && f.uid && f.uid !== W.uid).map((f) => f.uid))).slice(0, 20);
          if (ids.length && W.userApi && typeof W.userApi.profiles === 'function') {
            const got = await W.userApi.profiles(ids);
            if (dead || !got) return;
            ids.forEach((id) => { const n = got[id] && got[id].name; if (typeof n === 'string' && n.trim()) fb.names[id] = n.trim().slice(0, 40); });
            schedule();
          }
        } catch (e) { /* names are optional; rows fall back to "A friend" */ }
      })();

      return () => { dead = true; off(); };
    }
  };
})();
