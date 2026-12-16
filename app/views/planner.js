/* Wearly view: Planner and goals. Month calendar of planned outfits, goals, wishlist and the week ahead. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;

  if (!document.getElementById('wv-tap-style')) document.head.appendChild(h('style', { id: 'wv-tap-style' }, 'body:has(#main.wv-tap) :is(.chip,.btn-sm){min-height:44px}'));
  if (!document.getElementById('planner-style')) {
    document.head.appendChild(h('style', { id: 'planner-style' }, [
      '.planner-gridwrap{display:block}',
      '.planner-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;min-width:660px}',
      '.planner-dow{font-size:12px;font-weight:600;color:var(--muted);padding:0 4px}',
      '.planner-day{min-height:96px;border:1px solid var(--line);border-radius:10px;background:#fff;padding:6px;text-align:left;display:flex;flex-direction:column;gap:4px;cursor:pointer;min-width:0;color:var(--ink)}',
      '.planner-day:hover{border-color:var(--brand)}',
      '.planner-day.is-today{border-color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand)}',
      '.planner-day.is-past{background:var(--bg)}',
      '.planner-num{display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:13px}',
      '.planner-dot{width:8px;height:8px;border-radius:50%;background:var(--ok);flex:none}',
      '.planner-plan{display:flex;align-items:center;gap:3px;background:var(--brand-t);border-radius:6px;padding:2px 4px;font-size:11px;min-width:0}',
      '.planner-plan span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '.planner-agenda{display:none;position:relative;max-height:440px;overflow-y:auto;flex-direction:column;gap:6px}',
      '.planner-arow{display:flex;align-items:center;gap:10px;min-height:56px;width:100%;border:1px solid var(--line);border-radius:10px;background:#fff;padding:6px 10px;text-align:left;cursor:pointer;color:var(--ink)}',
      '.planner-arow.is-today{border-color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand)}',
      '.planner-adate{width:64px;flex:none;font-weight:600;font-size:13px}',
      '.planner-pick{max-height:230px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:4px}',
      '.planner-pick button{display:flex;gap:10px;align-items:center;width:100%;min-height:48px;border:0;background:none;text-align:left;padding:4px 6px;border-radius:8px;cursor:pointer;color:var(--ink)}',
      '.planner-pick button[aria-pressed="true"]{background:var(--brand-t)}',
      '.planner-warn{background:var(--orange-t);color:var(--orange);border-radius:10px;padding:10px 12px;font-size:13px}',
      '.planner-box{border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px}',
      '.planner-grow{flex:1;min-width:0}',
      '.planner-today{font-size:10px;font-weight:700;color:var(--brand);text-transform:uppercase;letter-spacing:.04em}',
      '.planner-trip{background:var(--tile)}',
      '.planner-min{min-width:44px}',
      '.planner-legend{display:flex;gap:8px;align-items:baseline}.planner-legend .planner-dot{position:relative;top:-1px}',
      '@media (max-width:700px){.planner-gridwrap{display:none}.planner-agenda{display:flex}}'
    ].join('\n')));
  }

  /* ---------- date helpers ('YYYY-MM' month keys) ---------- */
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, MONTH_RE = /^\d{4}-\d{2}$/;
  const monthOf = (ymd) => String(ymd).slice(0, 7);
  const addMonths = (ym, n) => { const p = ym.split('-').map(Number); return monthOf(W.ymd(new Date(p[0], p[1] - 1 + n, 1))); };
  const addDays = (ymd, n) => { const d = W.parseYmd(ymd); d.setDate(d.getDate() + n); return W.ymd(d); };
  const fmtMonth = (ym) => W.parseYmd(ym + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const fmtLong = (ymd) => W.fmtDate(ymd, { weekday: 'long', day: 'numeric', month: 'long' });
  const dowName = (i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }); /* 1 Jan 2024 was a Monday */

  /* ---------- data helpers ---------- */
  const item = (id) => W.store.get('items', id);
  const planIds = (plan) => {
    let ids = (plan.itemIds || []).filter(item);
    if (!ids.length && plan.outfitId) { const o = W.store.get('outfits', plan.outfitId); if (o) ids = (o.itemIds || []).filter(item); }
    return ids;
  };
  const planLabel = (plan) => {
    if (plan.label) return plan.label;
    const o = plan.outfitId && W.store.get('outfits', plan.outfitId);
    if (o && o.name) return o.name;
    const n = planIds(plan).length; return n + (n === 1 ? ' item' : ' items');
  };
  /* outfits chosen for trip days, shown read-only on the calendar */
  const tripDaysOn = (date) => { const out = [];
    W.store.all('trips').forEach((t) => (Array.isArray(t.days) ? t.days : []).forEach((d) => { const o = d && d.date === date && d.outfitId && W.store.get('outfits', d.outfitId);
      if (o) out.push({ tripId: t.id, trip: true, date, outfitId: o.id, itemIds: (o.itemIds || []).filter(item), label: (t.name || 'Trip') + (d.label ? ': ' + d.label : '') }); }));
    return out; };
  const plansOn = (date) => W.store.all('plans').filter((p) => p.date === date).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const washSoon = (ids, date) => { const d = W.daysBetween(W.today(), date); if (d < 0 || d > 2) return [];
    return ids.map(item).filter((it) => it && W.model.laundry(it) === 'wash'); };
  const shares = (a, b) => (a || []).some((x) => (b || []).includes(x));
  const goalState = (g) => {
    const target = Math.max(1, parseInt(g.target, 10) || 1);
    const linked = (g.itemIds || []).filter(item);
    const auto = g.type === 'wear' && linked.length > 0;
    const progress = auto ? W.store.all('wearlogs').filter((l) => monthOf(l.date) === g.month && shares(l.itemIds, linked)).length : Math.max(0, parseInt(g.progress, 10) || 0);
    const done = auto ? progress >= target : !!g.done;
    return { target, linked, auto, progress, done, pct: done ? 100 : Math.min(100, Math.round(progress / target * 100)) };
  };
  const TYPES = [['buy', 'Buy'], ['try', 'Try'], ['wear', 'Wear'], ['other', 'Other']];
  const typeLabel = (t) => (TYPES.find((x) => x[0] === t) || TYPES[3])[1];

  /* run an async action from a button: disable it, show a spinner, report failures */
  const busy = async (btn, fn) => {
    const kids = Array.from(btn.childNodes); btn.disabled = true; btn.textContent = ''; btn.appendChild(W.ui.spinner());
    try { await fn(); } catch (e) { console.error(e); W.ui.toast('That did not save. Check your connection and try again.'); }
    finally { btn.disabled = false; btn.textContent = ''; kids.forEach((k) => btn.appendChild(k)); }
  };
  const thumbs = (ids, size, max) => ids.slice(0, max).map((id) => W.ui.thumb(item(id), size));

  /* searchable, filterable multi-select list of items. sel is a Set of ids owned by the caller. */
  function makePicker(getPool, sel, onChange, emptyEl) {
    let q = '', cat = '';
    const list = h('div', { class: 'planner-pick', role: 'group', 'aria-label': 'Items to choose from' });
    const count = h('p', { class: 'small muted', 'aria-live': 'polite' });
    const catSel = h('select', { onchange: (e) => { cat = e.target.value; drawList(); } });
    const search = h('input', { type: 'search', placeholder: 'Name or colour', oninput: (e) => { q = e.target.value.trim().toLowerCase(); drawList(); } });
    const setCount = () => { count.textContent = sel.size ? sel.size + (sel.size === 1 ? ' item chosen' : ' items chosen') : 'Nothing chosen yet'; };
    function drawList() {
      const pool = getPool(); list.textContent = '';
      if (!pool.length) { list.appendChild(emptyEl()); setCount(); return; }
      const rows = pool.filter((i) => (!cat || i.category === cat) && (!q || [i.name, i.color, i.category].join(' ').toLowerCase().includes(q)));
      if (!rows.length) list.appendChild(h('p', { class: 'muted small', style: { padding: '10px' } }, 'Nothing matches. Try a different search or category.'));
      rows.forEach((i) => {
        const b = h('button', { type: 'button', 'aria-pressed': sel.has(i.id) ? 'true' : 'false', onclick: () => {
          if (sel.has(i.id)) sel.delete(i.id); else sel.add(i.id);
          b.setAttribute('aria-pressed', sel.has(i.id) ? 'true' : 'false'); setCount(); if (onChange) onChange();
        } }, W.ui.thumb(i, 40), h('span', { class: 'col planner-grow', style: { gap: '0' } }, h('span', { class: 'strong' }, i.name || i.category), h('span', { class: 'small muted' }, i.category)),
        W.model.laundry(i) === 'wash' ? h('span', { class: 'badge badge-warn' }, 'In the wash') : null);
        list.appendChild(b);
      });
      setCount();
    }
    function refresh() {
      const pool = getPool(); const cats = W.CATEGORIES.filter((c) => pool.some((i) => i.category === c));
      if (!cats.includes(cat)) cat = '';
      catSel.textContent = ''; catSel.appendChild(h('option', { value: '' }, 'All categories'));
      cats.forEach((c) => catSel.appendChild(h('option', { value: c }, c))); catSel.value = cat;
      drawList();
    }
    refresh();
    return { el: h('div', { class: 'col' }, h('div', { class: 'grid cols-2' }, W.ui.field('Search', search), W.ui.field('Category', catSel)), list, count), refresh };
  }

  W.views.planner = {
    render(root, params) {
      params = params || {};
      const today = W.today();
      let viewMonth = monthOf(today);
      let goalMonth = 'all';
      root.classList.add('wv-tap');
      const modals = new Set();
      const closeAll = () => Array.from(modals).forEach((m) => m.close());
      const nav = (name, p) => { closeAll(); W.go(name, p); };
      const openModal = (o, offStore) => {
        const m = W.ui.modal(Object.assign({}, o, { onClose: () => { modals.delete(m); if (offStore) offStore(); } }));
        modals.add(m); return m;
      };

      /* ---------- day modal ---------- */
      function openDay(date, pre) {
        pre = pre || {};
        const sel = new Set((pre.itemIds || []).filter(item));
        let outfitId = pre.outfitId && W.store.get('outfits', pre.outfitId) ? pre.outfitId : '';
        let mode = outfitId ? 'outfit' : (sel.size || !W.store.all('outfits').length ? 'items' : 'outfit');
        const isPast = date < today, canWear = date <= today;
        const plansBox = h('div', { class: 'col' }), formBox = h('div', { class: 'col' }), warnBox = h('div', { 'aria-live': 'polite' });
        const labelIn = h('input', { type: 'text', maxlength: '80', placeholder: 'For example: work, dinner, wedding', list: 'planner-occasions' });
        const occList = h('datalist', { id: 'planner-occasions' }, W.OCCASIONS.map((o) => h('option', { value: o })));
        const chosen = () => {
          if (mode === 'items') return Array.from(sel).filter(item);
          const o = outfitId && W.store.get('outfits', outfitId); return o ? (o.itemIds || []).filter(item) : [];
        };
        const drawWarn = () => {
          warnBox.textContent = ''; const wet = washSoon(chosen(), date);
          if (wet.length) warnBox.appendChild(h('p', { class: 'planner-warn' }, 'In the wash right now: ' + wet.map((i) => i.name || i.category).join(', ') + '. You can still plan it, but it may not be ready by ' + W.fmtDate(date) + '.'));
        };
        const picker = makePicker(() => W.model.items(), sel, drawWarn, () => W.ui.empty('Your closet is empty. Add a few items first.', W.ui.btn('Add an item', () => nav('add'), { icon: 'plus' })));

        function drawPlans() {
          plansBox.textContent = ''; const plans = plansOn(date), tripDays = tripDaysOn(date);
          tripDays.forEach((t) => plansBox.appendChild(h('div', { class: 'planner-box' },
            h('div', { class: 'row spread' }, h('span', { class: 'strong' }, t.label), h('span', { class: 'badge' }, 'From a trip')),
            t.itemIds.length ? h('div', { class: 'row', style: { gap: '6px' } }, thumbs(t.itemIds, 44, 6)) : h('p', { class: 'small muted' }, 'The items in this outfit are no longer in your closet.'),
            h('div', { class: 'row' }, W.ui.btn('Open trips', () => nav('trips'), { icon: 'users', cls: 'btn-sm' })))));
          if (!plans.length && !tripDays.length) { plansBox.appendChild(h('p', { class: 'muted' }, isPast ? 'Nothing was planned for this day.' : 'Nothing planned for this day yet. Add an outfit below.')); return; }
          plans.forEach((p) => {
            const ids = planIds(p), wet = washSoon(ids, date);
            const lab = h('input', { type: 'text', maxlength: '80', value: p.label || '', placeholder: planLabel(p), onchange: (e) => {
              const v = e.target.value.trim(); W.store.patch('plans', p.id, { label: v }).then(() => W.ui.toast('Label saved.')); } });
            plansBox.appendChild(h('div', { class: 'planner-box' },
              ids.length ? h('div', { class: 'row', style: { gap: '6px' } }, thumbs(ids, 44, 6), ids.length > 6 ? h('span', { class: 'small muted' }, '+' + (ids.length - 6) + ' more') : null)
                : h('p', { class: 'small muted' }, 'The items in this plan are no longer in your closet.'),
              h('p', { class: 'small muted' }, ids.map((id) => item(id).name || item(id).category).join(', ')),
              wet.length ? h('p', { class: 'planner-warn' }, 'In the wash: ' + wet.map((i) => i.name || i.category).join(', ') + '.') : null,
              W.ui.field('Label or occasion', lab),
              h('div', { class: 'row' },
                ids.length ? W.ui.btn('Try on', () => nav('tryon', { itemIds: ids }), { icon: 'body', cls: 'btn-sm' }) : null,
                ids.length && canWear ? W.ui.btn('Wore this', () => nav('wear', { itemIds: ids, date }), { icon: 'check', cls: 'btn-sm' }) : null,
                W.ui.btn('Remove', (e) => { const b = e.currentTarget; W.ui.confirm('Remove this plan?', '"' + planLabel(p) + '" on ' + W.fmtDate(date) + ' will be removed. Your clothes and saved outfits stay as they are.', 'Remove plan').then((ok) => {
                  if (ok) busy(b, async () => { await W.store.remove('plans', p.id); W.ui.toast('Plan removed.'); }); }); }, { icon: 'trash', cls: 'btn-sm btn-danger', aria: 'Remove plan ' + planLabel(p) }))));
          });
        }
        function drawForm() {
          formBox.textContent = ''; const outfits = W.store.all('outfits');
          if (outfitId && !W.store.get('outfits', outfitId)) outfitId = '';
          formBox.appendChild(h('div', { class: 'row', role: 'group', 'aria-label': 'How to choose' },
            W.ui.chip('Saved outfit', mode === 'outfit', () => { mode = 'outfit'; drawForm(); }),
            W.ui.chip('Pick items', mode === 'items', () => { mode = 'items'; drawForm(); })));
          if (mode === 'outfit') {
            if (!outfits.length) formBox.appendChild(h('p', { class: 'muted' }, 'You have no saved outfits yet. Choose "Pick items" to build one for this day.'));
            else {
              const s = h('select', { onchange: (e) => { outfitId = e.target.value; drawForm(); } }, h('option', { value: '' }, 'Choose an outfit'),
                outfits.map((o) => h('option', { value: o.id }, (o.name || 'Untitled outfit') + ' (' + W.model.outfitItems(o).length + ' items)')));
              s.value = outfitId; formBox.appendChild(W.ui.field('Saved outfit', s));
              const ids = chosen(); if (ids.length) formBox.appendChild(h('div', { class: 'row', style: { gap: '6px' } }, thumbs(ids, 44, 8)));
              else if (outfitId) formBox.appendChild(h('p', { class: 'small muted' }, 'The items in this outfit are no longer in your closet.'));
            }
          } else formBox.appendChild(picker.el);
          drawWarn();
        }
        const save = (e) => busy(e.currentTarget, async () => {
          const ids = chosen();
          if (!ids.length) { W.ui.toast(mode === 'outfit' ? 'Choose a saved outfit first.' : 'Pick at least one item first.'); return; }
          await W.store.put('plans', { date, outfitId: mode === 'outfit' ? outfitId : null, itemIds: ids, label: labelIn.value.trim() });
          W.ui.toast('Planned for ' + W.fmtDate(date) + '.');
          labelIn.value = ''; sel.clear(); outfitId = ''; picker.refresh(); drawForm();
        });
        drawPlans(); drawForm();
        const off = W.store.on((c) => {
          if (c === 'plans' || c === 'items' || c === 'outfits' || c === 'trips') drawPlans();
          if (c === 'items') { Array.from(sel).forEach((id) => { if (!item(id)) sel.delete(id); }); picker.refresh(); drawWarn(); }
          if (c === 'outfits' && mode === 'outfit') drawForm();
        });
        openModal({ title: fmtLong(date), body: h('div', { class: 'col' },
          h('h3', {}, isPast ? 'What was planned' : 'Planned outfits'), plansBox,
          h('h3', {}, 'Plan an outfit'), formBox, W.ui.field('Label or occasion (optional)', labelIn), occList, warnBox),
          actions: [W.ui.btn('Save plan', save, { primary: true, icon: 'check' })] }, off);
      }

      /* ---------- goal modal ---------- */
      function openGoal(goal) {
        const g = goal || {};
        const sel = new Set((g.itemIds || []).filter(item));
        let type = TYPES.some((t) => t[0] === g.type) ? g.type : 'wear';
        const cur = monthOf(today); const months = [];
        for (let i = -1; i <= 17; i++) months.push(addMonths(cur, i));
        let month = MONTH_RE.test(g.month || '') ? g.month : (goalMonth !== 'all' ? goalMonth : cur);
        if (!months.includes(month)) { months.push(month); months.sort(); }
        const titleIn = h('input', { type: 'text', maxlength: '100', value: g.title || '', placeholder: 'For example: wear the linen shirt five times' });
        const targetIn = h('input', { type: 'number', min: '1', max: '999', step: '1', inputmode: 'numeric', value: String(g.target || 1) });
        const typeSel = h('select', {}, TYPES.map((t) => h('option', { value: t[0] }, t[1]))); typeSel.value = type;
        const monthSel = h('select', {}, months.map((m) => h('option', { value: m }, fmtMonth(m)))); monthSel.value = month;
        const hint = h('p', { class: 'small muted' }), err = h('p', { class: 'small', role: 'alert', style: { color: 'var(--danger)' } });
        const pool = () => type === 'buy' ? W.model.items({ wishlist: true }) : W.model.items();
        const setHint = () => { hint.textContent = type === 'buy' ? 'Link the wishlist items you want to buy. Marking one as bought can tick this goal.'
          : type === 'wear' ? 'Link items and progress is counted from your wear log in that month.' : 'Linking items is optional.'; };
        const picker = makePicker(pool, sel, null, () => type === 'buy'
          ? W.ui.empty('No wishlist items yet.', W.ui.btn('Add wishlist item', () => nav('add', { wishlist: true }), { icon: 'plus' }))
          : W.ui.empty('Your closet is empty.', W.ui.btn('Add an item', () => nav('add'), { icon: 'plus' })));
        typeSel.addEventListener('change', () => { type = typeSel.value; const ok = new Set(pool().map((i) => i.id));
          Array.from(sel).forEach((id) => { if (!ok.has(id)) sel.delete(id); }); setHint(); picker.refresh(); });
        setHint();
        const save = (e) => busy(e.currentTarget, async () => {
          const title = titleIn.value.trim(), target = parseInt(targetIn.value, 10);
          if (!title) { err.textContent = 'Give the goal a short title.'; titleIn.focus(); return; }
          if (!(target >= 1 && target <= 999)) { err.textContent = 'Target must be a whole number from 1 to 999.'; targetIn.focus(); return; }
          const doc = Object.assign({}, goal || { progress: 0, done: false }, { title, type, month: monthSel.value, target, itemIds: Array.from(sel).filter(item) });
          if (!goal) doc.progress = 0;
          await W.store.put('goals', doc);
          if (goalMonth !== 'all') goalMonth = doc.month;
          W.ui.toast(goal ? 'Goal updated.' : 'Goal added.'); m.close(); draw();
        });
        const off = W.store.on((c) => { if (c === 'items') picker.refresh(); });
        const m = openModal({ title: goal ? 'Edit goal' : 'Add a goal', body: h('div', { class: 'col' },
          W.ui.field('Title', titleIn),
          h('div', { class: 'grid cols-2' }, W.ui.field('Type', typeSel), W.ui.field('Month', monthSel)),
          W.ui.field('Target number', targetIn),
          h('h3', {}, 'Linked items (optional)'), hint, picker.el, err),
          actions: [W.ui.btn(goal ? 'Save changes' : 'Add goal', save, { primary: true, icon: 'check' })] }, off);
      }

      /* ---------- calendar ---------- */
      function calendarCard() {
        const plans = {}; W.store.all('plans').forEach((p) => { (plans[p.date] = plans[p.date] || []).push(p); });
        const tripPlans = {}; W.store.all('trips').forEach((t) => (Array.isArray(t.days) ? t.days : []).forEach((d) => { if (d && d.date && d.outfitId && !tripPlans[d.date]) tripPlans[d.date] = tripDaysOn(d.date); }));
        const worn = new Set(W.store.all('wearlogs').map((l) => l.date));
        const p = viewMonth.split('-').map(Number), y = p[0], mo = p[1] - 1;
        const offset = (new Date(y, mo, 1).getDay() + 6) % 7, daysIn = new Date(y, mo + 1, 0).getDate();
        const move = (n) => { viewMonth = n === 0 ? monthOf(today) : addMonths(viewMonth, n); draw(); };
        const aria = (d, list) => fmtLong(d) + (d === today ? ', today' : '') + ', ' + (list.length ? list.length + (list.length === 1 ? ' outfit planned' : ' outfits planned') : 'nothing planned') + (worn.has(d) ? ', wear logged' : '');
        const cal = h('div', { class: 'planner-cal' }); const agenda = h('div', { class: 'planner-agenda' }); let todayRow = null;
        for (let i = 0; i < 7; i++) cal.appendChild(h('div', { class: 'planner-dow' }, dowName(i)));
        for (let i = 0; i < offset; i++) cal.appendChild(h('div', { 'aria-hidden': 'true' }));
        for (let day = 1; day <= daysIn; day++) {
          const d = W.ymd(new Date(y, mo, day)); const list = (plans[d] || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).concat(tripPlans[d] || []);
          const cls = (d === today ? ' is-today' : '') + (d < today ? ' is-past' : '');
          cal.appendChild(h('button', { type: 'button', class: 'planner-day' + cls, 'aria-label': aria(d, list), onclick: () => openDay(d) },
            h('span', { class: 'planner-num' }, h('span', {}, String(day), d === today ? h('span', { class: 'planner-today' }, ' Today') : null), worn.has(d) ? h('span', { class: 'planner-dot', title: 'Wear logged' }) : null),
            list.slice(0, 2).map((pl) => h('span', { class: 'planner-plan' + (pl.trip ? ' planner-trip' : '') }, thumbs(planIds(pl), 20, 3), h('span', {}, planLabel(pl)))),
            list.length > 2 ? h('span', { class: 'small muted' }, '+' + (list.length - 2) + ' more') : null));
          const row = h('button', { type: 'button', class: 'planner-arow' + cls, 'aria-label': aria(d, list), onclick: () => openDay(d) },
            h('span', { class: 'planner-adate' }, W.fmtDate(d, { weekday: 'short', day: 'numeric' }), d === today ? h('span', { class: 'planner-today', style: { display: 'block' } }, 'Today') : null),
            h('span', { class: 'col planner-grow', style: { gap: '4px' } }, list.length
              ? list.map((pl) => h('span', { class: 'planner-plan' + (pl.trip ? ' planner-trip' : '') }, thumbs(planIds(pl), 24, 3), h('span', {}, planLabel(pl))))
              : h('span', { class: 'small muted' }, d < today ? 'Nothing planned' : 'Tap to plan')),
            worn.has(d) ? h('span', { class: 'planner-dot', title: 'Wear logged' }) : null);
          if (d === today) todayRow = row; agenda.appendChild(row);
        }
        if (todayRow && window.requestAnimationFrame) window.requestAnimationFrame(() => { agenda.scrollTop = Math.max(0, todayRow.offsetTop - 8); });
        const monthHas = Object.keys(plans).concat(Object.keys(tripPlans)).some((d) => monthOf(d) === viewMonth);
        return h('section', { class: 'card', 'aria-label': 'Calendar' },
          h('div', { class: 'row spread' }, h('h2', { 'aria-live': 'polite' }, fmtMonth(viewMonth)),
            h('div', { class: 'row' },
              W.ui.btn('', () => move(-1), { icon: 'back', cls: 'btn-icon', aria: 'Previous month' }),
              W.ui.btn('Today', () => move(0), { disabled: viewMonth === monthOf(today) }),
              W.ui.btn('', () => move(1), { icon: 'next', cls: 'btn-icon', aria: 'Next month' }))),
          h('div', { class: 'planner-gridwrap scroll-x' }, cal), agenda,
          h('p', { class: 'small muted planner-legend' }, h('span', { class: 'planner-dot' }), h('span', {}, 'A dot means a wear was logged that day.' + (monthHas ? '' : ' Nothing is planned this month yet. Choose a day to plan an outfit.'))));
      }

      /* ---------- coming up ---------- */
      function comingCard() {
        const end = addDays(today, 6);
        let tripList = []; for (let i = 0; i <= 6; i++) tripList = tripList.concat(tripDaysOn(addDays(today, i)));
        const list = W.store.all('plans').filter((p) => DATE_RE.test(p.date || '') && p.date >= today && p.date <= end).concat(tripList)
          .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0));
        const body = h('div', {});
        if (!list.length) body.appendChild(W.ui.empty('Nothing planned for the next 7 days.', W.ui.btn('Plan today', () => openDay(today), { icon: 'plus' })));
        list.forEach((p) => {
          const ids = planIds(p), n = W.daysBetween(today, p.date), wet = washSoon(ids, p.date);
          body.appendChild(h('div', { class: 'list-row' },
            h('div', { class: 'row', style: { gap: '4px', flex: 'none' } }, ids.length ? thumbs(ids, 36, 3) : W.ui.icon('cal')),
            h('div', { class: 'col planner-grow', style: { gap: '2px' } }, h('span', { class: 'strong' }, planLabel(p)),
              h('span', { class: 'small muted' }, (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : W.fmtDate(p.date, { weekday: 'long' })) + ', ' + W.fmtDate(p.date)),
              wet.length ? h('span', { class: 'badge badge-warn', style: { alignSelf: 'flex-start' } }, wet.length + ' in the wash') : null),
            W.ui.btn('Open', () => openDay(p.date), { cls: 'btn-sm', aria: 'Open ' + fmtLong(p.date) })));
        });
        return h('section', { class: 'card' }, h('h2', {}, 'Coming up'), body);
      }

      /* ---------- goals ---------- */
      function goalsCard() {
        const all = W.store.all('goals'), cur = monthOf(today);
        const months = new Set(all.map((g) => g.month).filter((m) => MONTH_RE.test(m || '')));
        for (let i = 0; i < 12; i++) months.add(addMonths(cur, i));
        const sel = h('select', { onchange: (e) => { goalMonth = e.target.value; draw(); } }, h('option', { value: 'all' }, 'All months'),
          Array.from(months).sort().map((m) => h('option', { value: m }, fmtMonth(m) + (m === cur ? ' (this month)' : ''))));
        sel.value = goalMonth;
        const shown = all.filter((g) => goalMonth === 'all' || g.month === goalMonth);
        const body = h('div', { class: 'col' });
        if (!shown.length) body.appendChild(W.ui.empty(goalMonth === 'all' ? 'No goals yet. Set one small thing to buy, try or wear.' : 'No goals for ' + fmtMonth(goalMonth) + ' yet.',
          W.ui.btn('Add a goal', () => openGoal(null), { icon: 'plus' })));
        const groups = {}; shown.forEach((g) => { const k = MONTH_RE.test(g.month || '') ? g.month : ''; (groups[k] = groups[k] || []).push(g); });
        Object.keys(groups).sort().forEach((k) => {
          const doneN = groups[k].filter((g) => goalState(g).done).length;
          body.appendChild(h('div', { class: 'row spread' }, h('h3', {}, k ? fmtMonth(k) : 'No month set'), h('span', { class: 'small muted' }, doneN + ' of ' + groups[k].length + ' done')));
          groups[k].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach((g) => body.appendChild(goalRow(g)));
        });
        return h('section', { class: 'card' }, h('div', { class: 'row spread' }, h('h2', {}, 'Goals'), W.ui.btn('Add goal', () => openGoal(null), { icon: 'plus', cls: 'btn-sm' })),
          W.ui.field('Month', sel), body);
      }
      function goalRow(g) {
        const s = goalState(g);
        const act = (fields, msg) => (e) => busy(e.currentTarget, async () => { await W.store.patch('goals', g.id, fields); if (msg) W.ui.toast(msg); });
        const del = async () => { if (await W.ui.confirm('Delete this goal?', '"' + (g.title || 'Untitled goal') + '" and its progress will be removed. This cannot be undone.', 'Delete goal')) {
          await W.store.remove('goals', g.id); W.ui.toast('Goal deleted.'); } };
        const bar = h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(s.target), 'aria-valuenow': String(Math.min(s.progress, s.target)), 'aria-label': 'Progress on ' + (g.title || 'goal') }, h('i', { style: { width: s.pct + '%' } }));
        const canUndo = s.progress > 0 || s.done;
        const past = !s.done && MONTH_RE.test(g.month || '') && g.month < monthOf(today);
        return h('div', { class: 'planner-box' },
          h('div', { class: 'row spread', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } },
            h('div', { class: 'col planner-grow', style: { gap: '4px' } }, h('span', { class: 'strong' }, g.title || 'Untitled goal'),
              h('div', { class: 'row', style: { gap: '6px' } }, h('span', { class: 'badge' }, typeLabel(g.type)), s.done ? h('span', { class: 'badge badge-ok' }, 'Done') : null,
                past ? h('span', { class: 'badge badge-warn' }, 'Past') : null)),
            h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '4px' } },
              W.ui.btn('', () => openGoal(g), { icon: 'edit', cls: 'btn-icon', aria: 'Edit goal ' + (g.title || '') }),
              W.ui.btn('', del, { icon: 'trash', cls: 'btn-icon btn-danger', aria: 'Delete goal ' + (g.title || '') }))),
          s.linked.length ? h('div', { class: 'row', style: { gap: '6px' } }, thumbs(s.linked, 32, 6), s.linked.length > 6 ? h('span', { class: 'small muted' }, '+' + (s.linked.length - 6)) : null) : null,
          bar, h('p', { class: 'small muted' }, s.progress + ' of ' + s.target + (s.auto ? '. Counted from your wear log in ' + (MONTH_RE.test(g.month || '') ? fmtMonth(g.month) : 'that month') + '.' : '')),
          past ? h('div', { class: 'row' }, W.ui.btn('Move to this month', act({ month: monthOf(today) }, 'Goal moved to this month.'), { cls: 'btn-sm', icon: 'cal' })) : null,
          s.auto ? h('div', { class: 'row' }, W.ui.btn('Log a wear', () => nav('wear', { itemIds: s.linked }), { icon: 'check', cls: 'btn-sm' }))
            : h('div', { class: 'row' },
              W.ui.btn('+1', act({ progress: s.progress + 1, done: s.done || s.progress + 1 >= s.target }), { cls: 'btn-sm planner-min', disabled: s.done, aria: 'Add one to ' + (g.title || 'goal') }),
              W.ui.btn('Mark done', act({ done: true }, 'Goal done. Nice work.'), { cls: 'btn-sm', icon: 'check', disabled: s.done }),
              W.ui.btn('Undo', act(s.done && s.progress < s.target ? { done: false } : { done: false, progress: Math.max(0, s.progress - 1) }), { cls: 'btn-sm', icon: 'rotate', disabled: !canUndo })));
      }

      /* ---------- wishlist ---------- */
      async function bought(w) {
        const g = W.store.all('goals').find((x) => x.type === 'buy' && !goalState(x).done && (x.itemIds || []).includes(w.id));
        const s = g ? goalState(g) : null;
        if (!(await W.ui.confirm('Move to your closet?', '"' + (w.name || w.category) + '" will leave your wishlist and count as owned.' +
          (g ? ' Your goal "' + (g.title || 'Untitled goal') + '" moves from ' + s.progress + ' to ' + (s.progress + 1) + ' of ' + s.target + '.' : ''), 'I bought it'))) return;
        await W.store.patch('items', w.id, { wishlist: false });
        if (g) { const n = s.progress + 1; await W.store.patch('goals', g.id, { progress: n, done: n >= s.target }); }
        W.ui.toast((w.name || 'Item') + ' moved to your closet.' + (g ? (s.progress + 1 >= s.target ? ' Goal done.' : ' Goal updated: ' + (s.progress + 1) + ' of ' + s.target + '.') : ''));
      }
      /* keep stored progress of wear goals in step with the wear log, so other screens read the same numbers */
      let syncing = false;
      async function syncAutoGoals() {
        if (syncing) return; syncing = true;
        try { for (const g of W.store.all('goals')) { const s = goalState(g); if (s.auto && ((parseInt(g.progress, 10) || 0) !== s.progress || !!g.done !== s.done)) await W.store.patch('goals', g.id, { progress: s.progress, done: s.done }); } }
        catch (e) { console.error(e); } finally { syncing = false; }
      }
      function wishCard() {
        const wish = W.model.items({ wishlist: true }), closet = W.model.items();
        const body = h('div', {});
        if (!wish.length) body.appendChild(W.ui.empty('Nothing on your wishlist. Add something you are thinking of buying and try it with your closet first.',
          W.ui.btn('Add wishlist item', () => nav('add', { wishlist: true }), { icon: 'plus' })));
        wish.forEach((w) => {
          const tagged = (w.season || []).length || (w.occasion || []).length;
          const n = closet.filter((c) => shares(c.season, w.season) || shares(c.occasion, w.occasion)).length;
          const match = !tagged ? 'Add a season or occasion to see what it goes with.' : !closet.length ? 'Add closet items to see what it goes with.'
            : n ? 'Shares a season or occasion with ' + n + ' of your ' + closet.length + ' closet items.' : 'Nothing in your closet shares its season or occasion yet.';
          const price = W.ui.money(w.price);
          body.appendChild(h('div', { class: 'list-row', style: { flexWrap: 'wrap' } }, W.ui.thumb(w, 56),
            h('div', { class: 'col planner-grow', style: { gap: '2px', flexBasis: '140px' } }, h('span', { class: 'strong' }, w.name || w.category, ' ', h('span', { class: 'badge' }, 'Not owned yet')),
              h('span', { class: 'small muted' }, price ? w.category + ', ' + price : w.category + ', no price set'), h('span', { class: 'small muted' }, match)),
            h('div', { class: 'row' }, W.ui.btn('Test with my wardrobe', () => nav('tryon', { itemIds: [w.id] }), { icon: 'body', cls: 'btn-sm', aria: 'Test ' + (w.name || w.category) + ' with my wardrobe' }),
              W.ui.btn('I bought it', (e) => busy(e.currentTarget, () => bought(w)), { icon: 'check', cls: 'btn-sm', aria: 'I bought ' + (w.name || w.category) }))));
        });
        if (wish.length) { const priced = wish.filter((w) => typeof w.price === 'number' && isFinite(w.price)), noPrice = wish.length - priced.length;
          body.appendChild(h('p', { class: 'small muted', style: { paddingTop: '8px' } }, 'Total of stored prices: ' + (priced.length ? W.ui.money(priced.reduce((a, w) => a + w.price, 0)) : 'none') + (noPrice ? ' (' + noPrice + (noPrice === 1 ? ' item has' : ' items have') + ' no price)' : '') + '.')); }
        return h('section', { class: 'card' }, h('div', { class: 'row spread' }, h('h2', {}, 'Try before you buy'),
          wish.length ? W.ui.btn('Add wishlist item', () => nav('add', { wishlist: true }), { icon: 'plus', cls: 'btn-sm' }) : null),
          h('p', { class: 'muted' }, 'See a wishlist item on your avatar with clothes you already own before you spend.'), body);
      }

      /* ---------- page ---------- */
      function draw() {
        root.textContent = '';
        root.appendChild(W.ui.pageHead('Planner and goals', 'Plan what to wear, set monthly goals and try wishlist items first.', [
          W.ui.btn('Plan an outfit', () => openDay(today), { primary: true, icon: 'cal' }),
          W.ui.btn('Add goal', () => openGoal(null), { icon: 'target' })]));
        root.appendChild(calendarCard());
        root.appendChild(h('div', { class: 'grid cols-auto' }, comingCard(), goalsCard(), wishCard()));
      }

      const startDate = DATE_RE.test(params.date || '') && !isNaN(W.parseYmd(params.date)) ? params.date : null;
      if (startDate) viewMonth = monthOf(startDate);
      draw();
      syncAutoGoals();
      const off = W.store.on((c) => { if (['plans', 'goals', 'items', 'outfits', 'wearlogs', 'trips'].includes(c)) draw(); if (c === 'wearlogs' || c === 'items' || c === 'goals') syncAutoGoals(); });
      const preIds = Array.isArray(params.itemIds) ? params.itemIds : [];
      if (startDate || preIds.length || params.outfitId) openDay(startDate || today, { itemIds: preIds, outfitId: params.outfitId });
      return () => { off(); closeAll(); root.classList.remove('wv-tap'); };
    }
  };
})();
