/* Wearly: Your stylist. AI chat stylist with a rule-based fallback, plus a manual outfit builder. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;

  /* ---------- session state (kept while the app stays open) ---------- */
  let mode = 'ai';
  let chat = [];                       // {role:'user'|'ai', text, list:[ids], outfits:[{name,itemIds,why,saved}]}
  let draft = '';
  let busy = false;
  let ruleTurn = 0;                    // rotates the rule-based pick so "another idea" differs
  let onChat = null;                   // set by the mounted view, cleared on leave
  const opts = { wishlist: false, cleanOnly: true };
  let cleanTouched = false;            // true once the person changes "Prefer clean clothes" in this session
  /* shared settings, same defaults as views/settings.js */
  const userSettings = () => (W.store.profile().settings || {});
  const unwornDays = () => { const n = Math.round(Number(userSettings().unwornDays)); return isFinite(n) && n > 0 ? Math.min(365, Math.max(30, n)) : 90; };
  const build = { top: null, bottom: null, layer: null, shoes: null, socks: null, accessory: null };
  const SLOT_LABEL = { top: 'Top', bottom: 'Bottom', layer: 'Layer', shoes: 'Shoes', socks: 'Socks', accessory: 'Accessory' };
  const SLOT_ORDER = ['top', 'bottom', 'layer', 'shoes', 'socks', 'accessory'];
  const PROMPTS = ['What have I not worn for a long time?', 'Outfit for work tomorrow', 'What goes with my newest item?', 'What should I buy next to match what I own?'];

  if (!document.getElementById('wv-tap-style')) document.head.appendChild(h('style', { id: 'wv-tap-style' }, 'body:has(#main.wv-tap) :is(.chip,.btn-sm){min-height:44px}'));
  if (!document.getElementById('stylist-css')) {
    document.head.appendChild(h('style', { id: 'stylist-css' },
      '.stylist-msgs{display:flex;flex-direction:column;gap:12px;max-height:60vh;overflow-y:auto;padding:2px}' +
      '.stylist-b{max-width:min(640px,92%);padding:12px 14px;border-radius:14px;display:flex;flex-direction:column;gap:10px;white-space:pre-wrap;overflow-wrap:anywhere}' +
      '.stylist-me{align-self:flex-end;background:var(--brand);color:#fff}' +
      '.stylist-ai{align-self:flex-start;background:var(--tile)}' +
      '.stylist-out{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px;white-space:normal}' +
      '.stylist-slot{display:flex;align-items:center;gap:12px;min-height:72px;padding:10px;border:1px solid var(--line);border-radius:12px;background:var(--card);cursor:pointer;text-align:left;width:100%}' +
      '.stylist-slot:hover{border-color:var(--brand)}' +
      '.stylist-slots{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}' +
      '.stylist-pick{display:flex;align-items:center;gap:12px;min-height:56px;padding:6px 8px;border:0;border-top:1px solid var(--tile);background:none;cursor:pointer;text-align:left;width:100%}' +
      '.stylist-pick:hover{background:var(--brand-t)}' +
      '.stylist-grow{flex:1;min-width:0}'));
  }

  /* ---------- colour, season and wear facts ---------- */
  function tone(hex) {
    const c = W.ui.safeHex(hex); const r = parseInt(c.slice(1, 3), 16) / 255, g = parseInt(c.slice(3, 5), 16) / 255, b = parseInt(c.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let hue = 0;
    if (d) { hue = max === r ? ((g - b) / d) % 6 : (max === g ? (b - r) / d + 2 : (r - g) / d + 4); hue = (hue * 60 + 360) % 360; }
    return { neutral: s < 0.2 || l < 0.14 || l > 0.9, hue };
  }
  /* number of clearly different strong colours (hues more than 35 degrees apart) */
  function strongCount(items) {
    const reps = [];
    items.forEach((it) => { const t = tone(it.colorHex); if (t.neutral) return;
      if (!reps.some((r) => { const diff = Math.abs(r - t.hue); return Math.min(diff, 360 - diff) <= 35; })) reps.push(t.hue); });
    return reps.length;
  }
  function currentSeason() {
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }
    const south = /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji|Noumea)|^America\/(Sao_Paulo|Argentina|Buenos_Aires|Santiago|Montevideo|Asuncion)|^Africa\/(Johannesburg|Maputo|Harare|Windhoek|Gaborone|Maseru)|^Indian\/(Mauritius|Reunion|Antananarivo)/.test(tz);
    const m = (new Date().getMonth() + (south ? 6 : 0)) % 12;
    return m <= 1 || m === 11 ? 'Winter' : (m <= 4 ? 'Spring' : (m <= 7 ? 'Summer' : 'Autumn'));
  }
  const wornLine = (it) => { const lw = W.model.lastWorn(it.id), d = W.model.idleDays(it); return lw ? 'Last worn ' + d + (d === 1 ? ' day ago' : ' days ago') : 'Never worn, added ' + d + (d === 1 ? ' day ago' : ' days ago'); };
  const validItems = (ids) => (ids || []).map((id) => W.store.get('items', id)).filter((i) => i && !i.archived);
  const poolItems = () => W.model.items({ includeWishlist: opts.wishlist }).filter((i) => !(opts.cleanOnly && W.model.laundry(i) === 'wash'));

  /* ---------- rule-based outfit generator (no AI) ---------- */
  function ruleOutfit(text) {
    const season = currentSeason(), lower = String(text || '').toLowerCase();
    const occasion = W.OCCASIONS.find((o) => lower.includes(o.toLowerCase())) || null;
    const all = W.model.items().filter((i) => !(opts.cleanOnly && W.model.laundry(i) === 'wash'));
    const idle = new Map(all.map((i) => [i.id, W.model.idleDays(i)]));
    const score = (it) => { const ss = it.season || [], la = W.model.laundry(it);
      return idle.get(it.id) + (!ss.length || ss.includes(season) ? 45 : -120) + (la === 'clean' ? 30 : (la === 'wash' ? -200 : 0)) + (occasion && (it.occasion || []).includes(occasion) ? 40 : 0); };
    const bySlot = (slot) => all.filter((i) => W.slotOf(i.category) === slot).sort((a, b) => score(b) - score(a));
    const tops = bySlot('top'); if (!tops.length) return null;
    const chosen = [tops[ruleTurn % tops.length]];
    const pick = (slot, strict) => { const c = bySlot(slot).filter((i) => !strict || score(i) > -60); if (!c.length) return;
      chosen.push(c.find((i) => strongCount(chosen.concat(i)) <= 2) || c[0]); };
    if (chosen[0].category !== 'Dresses') pick('bottom');
    if (season === 'Autumn' || season === 'Winter') pick('layer', true);
    pick('shoes');
    ruleTurn++;
    if (chosen.length < 2) return null;
    const longest = chosen.slice().sort((a, b) => idle.get(b.id) - idle.get(a.id))[0];
    const strong = strongCount(chosen), washN = chosen.filter((i) => W.model.laundry(i) === 'wash').length;
    const why = 'Chosen for ' + season.toLowerCase() + (occasion ? ' and ' + occasion.toLowerCase() : '') + ', favouring pieces you have not worn lately. ' + longest.name + ' has waited ' + idle.get(longest.id) + ' days. ' +
      (strong === 0 ? 'All neutral colours.' : strong + (strong === 1 ? ' strong colour' : ' strong colours') + ' with neutrals.') + (washN ? ' ' + washN + ' of these need washing first.' : '');
    return { name: (occasion || season) + ' rule-based pick', itemIds: chosen.map((i) => i.id), why };
  }
  function ruleMsg(text, lead) {
    const o = ruleOutfit(text);
    if (!o) return { role: 'ai', text: lead + ' I need at least a top and one more piece (bottom or shoes) in your closet' + (opts.cleanOnly ? ' that are clean' : '') + ' to build an outfit. Add more clothes, or turn off "Prefer clean clothes".' };
    return { role: 'ai', text: lead, outfits: [o] };
  }
  const isUnwornQ = (t) => { t = t.toLowerCase(); return /unworn|forgot|neglect|gathering dust/.test(t) || (/(not|n't|never|long time|a while|ages|rarely|least)/.test(t) && /(worn|wear|wore|used)/.test(t)); };
  function localUnworn() {
    const days = unwornDays();
    const list = W.model.unworn(days).filter((i) => !(opts.cleanOnly && W.model.laundry(i) === 'wash')).slice(0, 12);
    if (!list.length) return { role: 'ai', text: 'Nothing in your closet has sat unworn for ' + days + ' days or more. This comes straight from your wear log. You can change the number of days in Privacy and data.' };
    return { role: 'ai', text: 'From your wear log: ' + list.length + (list.length === 1 ? ' piece has' : ' pieces have') + ' not been worn for ' + days + ' days or more, longest first.', list: list.map((i) => i.id) };
  }

  /* ---------- AI request and validation ---------- */
  function buildPrompt(text, pool, history) {
    const today = W.today(), end = W.ymd(new Date(Date.now() + 7 * 86400000));
    const wardrobe = pool.slice(0, 200).map((i) => { const o = { id: i.id, name: i.name, category: i.category, color: i.color || '', season: i.season || [], occasion: i.occasion || [], wears: W.model.wearCount(i.id), idleDays: W.model.idleDays(i), laundry: W.model.laundry(i), addedDaysAgo: Math.max(0, W.daysBetween(W.ymd(new Date(i.createdAt || Date.now())), today)) };
      if (i.wishlist) o.wishlist = true; return o; });
    const goals = W.store.all('goals').filter((g) => !g.done).map((g) => ({ title: g.title, type: g.type, month: g.month, target: g.target, progress: g.progress }));
    const plans = W.store.all('plans').filter((p) => p.date >= today && p.date <= end).map((p) => ({ date: p.date, label: p.label || '', itemIds: p.itemIds || [] }));
    return [
      'You are a personal stylist inside a wardrobe app. Be practical, kind and brief. Plain sentences, no emoji, no markdown.',
      'Today is ' + today + ' (' + currentSeason() + ' for this person).',
      'WARDROBE (JSON, the only clothes that exist; items with "wishlist": true are not owned yet):', JSON.stringify(wardrobe),
      'OPEN GOALS: ' + JSON.stringify(goals), 'PLANS FOR THE NEXT 7 DAYS: ' + JSON.stringify(plans),
      opts.cleanOnly ? 'Only use items whose laundry is "clean" or "worn". Never use items with laundry "wash".' : 'Prefer items that do not need washing (laundry "wash" means it is in the laundry basket).',
      opts.wishlist ? 'You may include wishlist items, and say clearly which pieces are wishlist.' : 'Use only owned items.',
      'RECENT CONVERSATION (oldest first): ' + JSON.stringify(history),
      'NEW MESSAGE FROM THE PERSON: ' + JSON.stringify(text),
      'Answer ONLY with JSON in exactly this shape: {"reply": string, "outfits": [{"name": string, "itemIds": [string], "why": string}], "unwornPicks": [string]}',
      'Rules: every id in itemIds and unwornPicks must be copied exactly from the WARDROBE list, never invented. Each outfit needs 2 to 6 items, at most one item per body area (one top, one bottom, one pair of shoes), and a one-sentence "why". Give 0 to 3 outfits. Use unwornPicks only when asked about clothes not worn for a long time (highest idleDays first, at most 10), otherwise []. If asked what to buy, describe the kind of piece and why it matches what they own in "reply"; do not invent items. If the wardrobe cannot answer the question, say so in "reply" and return empty arrays.'
    ].join('\n');
  }
  function validate(res, pool) {
    const ok = new Map(pool.map((i) => [i.id, i])); res = res && typeof res === 'object' ? res : {};
    const clean = (arr) => Array.from(new Set((Array.isArray(arr) ? arr : []).filter((x) => typeof x === 'string' && ok.has(x))));
    const outfits = (Array.isArray(res.outfits) ? res.outfits : []).slice(0, 4).map((o) => { const ids = clean(o && o.itemIds).slice(0, 8);
      return ids.length >= 2 ? { name: String((o && o.name) || 'Outfit idea').slice(0, 60), itemIds: ids, why: String((o && o.why) || '').slice(0, 320) } : null; }).filter(Boolean);
    const list = clean(res.unwornPicks).slice(0, 12);
    let reply = typeof res.reply === 'string' ? res.reply.trim().slice(0, 1600) : '';
    if (!reply && !outfits.length && !list.length) reply = 'I could not find a good answer from your closet for that. Try asking in a different way, or add more clothes.';
    return { role: 'ai', text: reply, outfits, list };
  }
  const notify = () => { if (onChat) onChat(); };
  async function send(text) {
    text = String(text || '').trim(); if (!text || busy) return;
    const history = chat.slice(-6).map((m) => ({ from: m.role === 'user' ? 'person' : 'stylist', text: String(m.text || '').slice(0, 400), outfits: (m.outfits || []).map((o) => o.name) }));
    chat.push({ role: 'user', text: text.slice(0, 600) }); draft = '';
    if (!W.model.items().length) { chat.push({ role: 'ai', text: 'Your closet is empty, so there is nothing to style yet. Add a few clothes first.' }); notify(); return; }
    const unwornQ = isUnwornQ(text);
    if (unwornQ) chat.push(localUnworn());
    if (!W.ai.ready()) { if (!unwornQ) chat.push(ruleMsg(text, 'The AI stylist is unavailable right now, so this is a rule-based suggestion.')); notify(); return; }
    const pool = poolItems();
    if (!pool.length) { chat.push({ role: 'ai', text: 'Every piece is in the laundry basket right now. Turn off "Prefer clean clothes" or mark some items as washed.' }); notify(); return; }
    busy = true; notify();
    try { chat.push(validate(await W.ai.json(buildPrompt(text, pool, history), { tier: 'default' }), pool)); }
    catch (e) { console.error(e);
      const m = unwornQ ? { role: 'ai', text: 'The AI stylist could not add outfit ideas just now. The list above comes from your wear log and is complete. You can try again or build an outfit yourself.' }
        : ruleMsg(text, 'The AI stylist did not answer, so here is a rule-based suggestion. You can try again or build an outfit yourself.');
      m.retry = text; chat.push(m); }
    busy = false; notify();
  }

  /* ---------- shared pieces ---------- */
  const thumbs = (items, size) => h('div', { class: 'row' }, items.map((it) => h('div', { title: it.name }, W.ui.thumb(it, size || 56, W.model.laundry(it) === 'wash' ? 'warn' : ''))));
  async function runBtn(btn, label, fn) {
    const old = Array.from(btn.childNodes); btn.disabled = true; btn.textContent = ''; btn.appendChild(W.ui.spinner(label));
    try { await fn(); } catch (e) { console.error(e); W.ui.toast('That did not work. Check your connection and try again.'); }
    if (btn.isConnected) { btn.textContent = ''; old.forEach((n) => btn.appendChild(n)); btn.disabled = false; }
  }
  function outfitCard(o) {
    const items = validItems(o.itemIds), ids = items.map((i) => i.id), wish = items.some((i) => i.wishlist);
    if (items.length < 2) return h('div', { class: 'stylist-out' }, h('p', { class: 'muted small' }, 'Some pieces of "' + o.name + '" are no longer in your closet.'));
    const saveBtn = W.ui.btn(o.saved ? 'Saved' : 'Save outfit', () => runBtn(saveBtn, 'Saving', async () => {
      await W.store.put('outfits', { name: o.name, itemIds: ids, occasion: '', source: 'ai', note: o.why || '' }); o.saved = true; W.ui.toast('Outfit saved'); notify(); }), { cls: 'btn-sm', icon: 'star', disabled: !!o.saved });
    return h('div', { class: 'stylist-out' },
      h('div', { class: 'row spread' }, h('h3', {}, o.name), wish ? h('span', { class: 'badge badge-warn' }, 'Includes wishlist') : null),
      thumbs(items), h('p', { class: 'small muted' }, items.map((i) => i.name).join(', ')), o.why ? h('p', {}, o.why) : null,
      h('div', { class: 'row' }, W.ui.btn('Try on in 3D', () => W.go('tryon', { itemIds: ids }), { cls: 'btn-sm', icon: 'body', primary: true }), saveBtn,
        W.ui.btn('Plan it', () => W.go('planner', { itemIds: ids }), { cls: 'btn-sm', icon: 'cal' }),
        wish ? null : W.ui.btn('Wore it today', () => W.go('wear', { itemIds: ids }), { cls: 'btn-sm', icon: 'check' })));
  }
  function itemList(ids) {
    const items = validItems(ids); if (!items.length) return null;
    return h('div', { class: 'stylist-out' }, items.map((it) => h('div', { class: 'list-row' }, W.ui.thumb(it, 44),
      h('div', { class: 'stylist-grow' }, h('div', { class: 'strong' }, it.name), h('div', { class: 'small muted' }, it.category + ' · ' + wornLine(it))))),
      items.length >= 2 ? h('div', { class: 'row' }, W.ui.btn('Style these myself', () => { mode = 'self'; W.go('stylist', { itemIds: items.map((i) => i.id) }); }, { cls: 'btn-sm', icon: 'edit' })) : null);
  }

  /* ---------- AI stylist mode ---------- */
  function drawChat(root) {
    const msgs = h('div', { class: 'stylist-msgs', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation' });
    const input = h('input', { type: 'text', class: 'input stylist-grow', placeholder: 'Ask about your closet', 'aria-label': 'Message to your stylist', maxlength: 600, value: draft,
      oninput: () => { draft = input.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } } });
    const sendBtn = W.ui.btn('Send', () => go(), { primary: true, icon: 'send' });
    const go = (t) => { const text = t || input.value; if (!String(text).trim() || busy) return; input.value = ''; send(text); };
    const paint = () => {
      msgs.textContent = '';
      if (!chat.length) msgs.appendChild(h('p', { class: 'muted' }, 'Ask anything about your own clothes. Answers use your closet, wear log, goals and plans. Nothing is made up.'));
      chat.forEach((m) => msgs.appendChild(h('div', { class: 'stylist-b ' + (m.role === 'user' ? 'stylist-me' : 'stylist-ai') },
        m.text ? h('div', {}, m.text) : null, m.list && m.list.length ? itemList(m.list) : null, (m.outfits || []).map(outfitCard),
        m.retry ? h('div', { class: 'row', style: { whiteSpace: 'normal' } }, W.ui.btn('Try again', () => { const t = m.retry; m.retry = null; go(t); }, { cls: 'btn-sm', icon: 'rotate', disabled: busy }),
          W.ui.btn('Build it myself', () => { mode = 'self'; W.go('stylist'); }, { cls: 'btn-sm', icon: 'edit' })) : null)));
      if (busy) msgs.appendChild(h('div', { class: 'stylist-b stylist-ai' }, W.ui.spinner('Looking through your closet')));
      sendBtn.disabled = busy; msgs.scrollTop = msgs.scrollHeight;
    };
    const toggles = h('div', { class: 'row' });
    const paintToggles = () => { toggles.textContent = '';
      toggles.appendChild(W.ui.chip('Only my closet', !opts.wishlist, () => { opts.wishlist = false; paintToggles(); }));
      toggles.appendChild(W.ui.chip('Include wishlist', opts.wishlist, () => { opts.wishlist = true; paintToggles(); }));
      toggles.appendChild(W.ui.chip('Prefer clean clothes', opts.cleanOnly, () => { opts.cleanOnly = !opts.cleanOnly; cleanTouched = true; paintToggles(); })); };
    paintToggles();
    if (!W.model.items().length) { root.appendChild(W.ui.empty('Your closet is empty. Add a few clothes and your stylist can start suggesting outfits.', W.ui.btn('Add your first item', () => W.go('add'), { primary: true, icon: 'plus' }))); return () => {}; }
    if (!W.ai.ready()) root.appendChild(h('div', { class: 'card', style: { background: 'var(--orange-t)' } },
      h('h2', {}, 'The AI stylist is unavailable right now'),
      h('p', {}, 'You can still build outfits yourself under "Style it myself", ask what you have not worn, and get outfits picked by rules: one piece per slot, clean first, right for the season, longest-idle first, at most two strong colours.'),
      h('div', { class: 'row' }, W.ui.btn('Suggest an outfit (rule-based)', () => { chat.push({ role: 'user', text: 'Suggest an outfit' }); chat.push(ruleMsg('', 'Here is a rule-based suggestion.')); notify(); }, { icon: 'spark' }))));
    root.appendChild(h('div', { class: 'card' }, toggles, msgs,
      h('div', { class: 'row' }, PROMPTS.map((p) => W.ui.chip(p, false, () => go(p)))),
      h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, input, sendBtn)));
    paint();
    return paint;
  }

  /* ---------- Style it myself mode ---------- */
  const buildItems = () => SLOT_ORDER.map((s) => build[s] && W.store.get('items', build[s])).filter((i) => i && !i.archived);
  function checks(items) {
    const out = [], add = (warn, text) => out.push({ warn, text });
    if (!items.length) return out;
    const strong = strongCount(items), neutrals = items.filter((i) => tone(i.colorHex).neutral).length;
    add(strong > 2, neutrals + (neutrals === 1 ? ' neutral' : ' neutrals') + ' and ' + strong + (strong === 1 ? ' strong colour' : ' strong colours') + '. ' + (strong > 2 ? 'More than two strong colours can clash. Swap one for a neutral.' : (strong === 0 ? 'Calm and easy to wear. One accent piece would add interest.' : 'Well balanced.')));
    const tagged = items.filter((i) => (i.season || []).length);
    if (tagged.length) { const common = W.SEASONS.filter((s) => tagged.every((i) => i.season.includes(s))), now = currentSeason();
      if (!common.length) add(true, 'These pieces share no season. Check ' + tagged.map((i) => i.name + ' (' + i.season.join(', ') + ')').join('; ') + '.');
      else add(!common.includes(now), 'Works for ' + common.join(', ') + '.' + (common.includes(now) ? '' : ' It is ' + now.toLowerCase() + ' now, so this may not suit today.')); }
    else add(false, 'No seasons set on these pieces, so the season check is skipped.');
    const wash = items.filter((i) => W.model.laundry(i) === 'wash'), worn = items.filter((i) => W.model.laundry(i) === 'worn');
    if (wash.length) add(true, 'Needs washing first: ' + wash.map((i) => i.name).join(', ') + '.');
    if (worn.length) add(false, 'Worn but fine to wear again: ' + worn.map((i) => i.name).join(', ') + '.');
    const top = build.top && W.store.get('items', build.top), missing = [];
    if (!top) missing.push('a top'); if (!build.bottom && !(top && top.category === 'Dresses')) missing.push('a bottom'); if (!build.shoes) missing.push('shoes');
    if (missing.length) add(true, 'Missing ' + missing.join(' and ') + '.'); else if (build.shoes && !build.socks) add(false, 'Complete. Add socks if these shoes need them.'); else add(false, 'Complete outfit.');
    return out;
  }
  function openPicker(slot, done) {
    const all = W.model.items().filter((i) => W.slotOf(i.category) === slot).sort((a, b) => W.model.idleDays(b) - W.model.idleDays(a));
    const list = h('div', { class: 'col', style: { gap: '0' } });
    const search = h('input', { type: 'search', placeholder: 'Search by name, colour or category', oninput: () => paint() });
    const choose = (id) => { build[slot] = id; m.close(); done(); };
    const paint = () => { const q = search.value.trim().toLowerCase(); list.textContent = '';
      const shown = all.filter((i) => !q || [i.name, i.color, i.category].join(' ').toLowerCase().includes(q));
      if (!all.length) list.appendChild(W.ui.empty('No ' + SLOT_LABEL[slot].toLowerCase() + ' pieces in your closet yet.', W.ui.btn('Add clothes', () => { m.close(); W.go('add'); }, { primary: true, icon: 'plus' })));
      else if (!shown.length) list.appendChild(h('p', { class: 'muted' }, 'Nothing matches that search.'));
      shown.forEach((it) => { const la = W.model.laundry(it);
        list.appendChild(h('button', { type: 'button', class: 'stylist-pick', 'aria-pressed': build[slot] === it.id ? 'true' : 'false', onclick: () => choose(it.id) }, W.ui.thumb(it, 44),
          h('span', { class: 'stylist-grow' }, h('span', { class: 'strong', style: { display: 'block' } }, it.name), h('span', { class: 'small muted' }, it.category + ' · ' + wornLine(it))),
          la === 'wash' ? h('span', { class: 'badge badge-warn' }, 'Needs wash') : (build[slot] === it.id ? h('span', { class: 'badge badge-ok' }, 'Chosen') : null))); }); };
    const m = W.ui.modal({ title: 'Choose ' + SLOT_LABEL[slot].toLowerCase(), body: h('div', { class: 'col' }, all.length ? W.ui.field('Search', search) : null, list),
      actions: [build[slot] ? W.ui.btn('Clear this slot', () => choose(null), { icon: 'x' }) : null, W.ui.btn('Cancel', () => m.close())] });
    paint();
  }
  function renameOutfit(o) {
    const input = h('input', { type: 'text', maxlength: 60, value: o.name || '', onkeydown: (e) => { if (e.key === 'Enter') save(); } });
    const saveBtn = W.ui.btn('Save name', () => save(), { primary: true });
    const save = () => { const name = input.value.trim(); if (!name) { W.ui.toast('Give the outfit a name.'); return; }
      runBtn(saveBtn, 'Saving', async () => { await W.store.patch('outfits', o.id, { name }); m.close(); }); };
    const m = W.ui.modal({ title: 'Rename outfit', body: W.ui.field('Outfit name', input), actions: [saveBtn, W.ui.btn('Cancel', () => m.close())] });
    input.focus();
  }
  function drawBuilder(root) {
    const slotsEl = h('div', { class: 'stylist-slots' }), checksEl = h('div', { class: 'col', style: { gap: '6px' } }), savedEl = h('div', { class: 'col' }), actionsEl = h('div', { class: 'row' });
    const nameIn = h('input', { type: 'text', maxlength: 60, placeholder: 'For example: Friday office' });
    const occSel = h('select', {}, h('option', { value: '' }, 'Any occasion'), W.OCCASIONS.map((o) => h('option', { value: o }, o)));
    const paintBuild = () => {
      SLOT_ORDER.forEach((s) => { const it = build[s] && W.store.get('items', build[s]); if (build[s] && (!it || it.archived)) build[s] = null; });
      slotsEl.textContent = ''; checksEl.textContent = ''; actionsEl.textContent = '';
      SLOT_ORDER.forEach((s) => { const it = build[s] && W.store.get('items', build[s]);
        slotsEl.appendChild(h('button', { type: 'button', class: 'stylist-slot', 'aria-label': SLOT_LABEL[s] + ': ' + (it ? it.name + '. Change' : 'empty. Choose a piece'), onclick: () => openPicker(s, paintBuild) },
          it ? W.ui.thumb(it, 52, W.model.laundry(it) === 'wash' ? 'warn' : '') : h('div', { class: 'thumb', style: { width: '52px', height: '52px', flex: 'none', color: 'var(--muted)' } }, W.ui.icon('plus', 20)),
          h('span', { class: 'stylist-grow' }, h('span', { class: 'small muted', style: { display: 'block' } }, SLOT_LABEL[s]), h('span', { class: 'strong' }, it ? it.name : 'Tap to choose')))); });
      const items = buildItems(), ids = items.map((i) => i.id);
      const cs = checks(items);
      if (!cs.length) checksEl.appendChild(h('p', { class: 'muted' }, 'Pick a piece to see colour, season and laundry checks.'));
      cs.forEach((c) => checksEl.appendChild(h('div', { class: 'row', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } }, h('span', { class: 'badge ' + (c.warn ? 'badge-warn' : 'badge-ok'), style: { flex: 'none' } }, c.warn ? 'Check' : 'Good'), h('span', {}, c.text))));
      const saveBtn = W.ui.btn('Save outfit', () => { const name = nameIn.value.trim(); if (!name) { W.ui.toast('Give the outfit a name first.'); nameIn.focus(); return; }
        runBtn(saveBtn, 'Saving', async () => { await W.store.put('outfits', { name, itemIds: ids, occasion: occSel.value, source: 'manual', note: '' }); nameIn.value = ''; W.ui.toast('Outfit saved'); }); }, { primary: true, icon: 'star', disabled: ids.length < 2 });
      actionsEl.appendChild(saveBtn);
      actionsEl.appendChild(W.ui.btn('See it in 3D', () => W.go('tryon', { itemIds: ids }), { icon: 'body', disabled: !ids.length }));
      actionsEl.appendChild(W.ui.btn('Plan it', () => W.go('planner', { itemIds: ids }), { icon: 'cal', disabled: !ids.length }));
      if (ids.length) actionsEl.appendChild(W.ui.btn('Clear all', () => { SLOT_ORDER.forEach((s) => { build[s] = null; }); paintBuild(); }, { icon: 'x' }));
      if (ids.length < 2) actionsEl.appendChild(h('span', { class: 'small muted' }, 'Choose at least two pieces to save.'));
    };
    const paintSaved = () => { savedEl.textContent = '';
      const outfits = W.store.all('outfits').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      if (!outfits.length) { savedEl.appendChild(W.ui.empty('No saved outfits yet. Build one above, or ask the AI stylist and save an idea you like.', W.ui.btn('Ask the AI stylist', () => { mode = 'ai'; W.go('stylist'); }, { icon: 'spark' }))); return; }
      outfits.forEach((o) => { const items = W.model.outfitItems(o).filter((i) => !i.archived), ids = items.map((i) => i.id), gone = (o.itemIds || []).length - items.length;
        const del = W.ui.btn('Delete', async () => { if (!(await W.ui.confirm('Delete this outfit?', '"' + o.name + '" will be removed. Your clothes and wear log stay as they are.', 'Delete'))) return;
          runBtn(del, 'Deleting', async () => { await W.store.remove('outfits', o.id); W.ui.toast('Outfit deleted'); }); }, { cls: 'btn-sm btn-danger', icon: 'trash' });
        savedEl.appendChild(h('div', { class: 'card' },
          h('div', { class: 'row spread' }, h('h3', {}, o.name || 'Untitled outfit'), h('div', { class: 'row' }, o.occasion ? h('span', { class: 'badge' }, o.occasion) : null, h('span', { class: 'badge' }, o.source === 'ai' ? 'AI idea' : 'Made by you'))),
          items.length ? thumbs(items, 52) : null, h('p', { class: 'small muted' }, items.length ? items.map((i) => i.name).join(', ') : 'The pieces of this outfit are no longer in your closet.'),
          gone > 0 && items.length ? h('p', { class: 'small' }, h('span', { class: 'badge badge-warn' }, gone + (gone === 1 ? ' piece' : ' pieces') + ' no longer in your closet')) : null,
          o.note ? h('p', { class: 'small' }, o.note) : null,
          h('div', { class: 'row' }, W.ui.btn('Try on', () => W.go('tryon', { itemIds: ids, outfitId: o.id }), { cls: 'btn-sm', icon: 'body', disabled: !ids.length }),
            W.ui.btn('Plan', () => W.go('planner', { itemIds: ids, outfitId: o.id }), { cls: 'btn-sm', icon: 'cal', disabled: !ids.length }),
            W.ui.btn('Log as worn', () => W.go('wear', { itemIds: ids, outfitId: o.id }), { cls: 'btn-sm', icon: 'check', disabled: !ids.length }),
            W.ui.btn('Rename', () => renameOutfit(o), { cls: 'btn-sm', icon: 'edit' }), del))); }); };
    if (!W.model.items().length) root.appendChild(W.ui.empty('Your closet is empty. Add clothes to start building outfits.', W.ui.btn('Add your first item', () => W.go('add'), { primary: true, icon: 'plus' })));
    else root.appendChild(h('div', { class: 'card' }, h('h2', {}, 'Build an outfit'), slotsEl, h('h3', {}, 'Live checks'), checksEl,
      h('div', { class: 'grid cols-auto' }, W.ui.field('Outfit name', nameIn), W.ui.field('Occasion', occSel)), actionsEl));
    root.appendChild(h('h2', {}, 'Saved outfits')); root.appendChild(savedEl);
    paintBuild(); paintSaved();
    return () => { paintBuild(); paintSaved(); };
  }

  /* ---------- view ---------- */
  W.views.stylist = {
    render(root, params) {
      params = params || {};
      root.classList.add('wv-tap');
      if (!cleanTouched) opts.cleanOnly = userSettings().preferCleanClothes !== false;
      if (Array.isArray(params.itemIds) && params.itemIds.length) {
        mode = 'self'; SLOT_ORDER.forEach((s) => { build[s] = null; });
        validItems(params.itemIds).forEach((it) => { const s = W.slotOf(it.category); if (!build[s]) build[s] = it.id; });
      }
      let repaint = null, hadItems = W.model.items().length > 0;
      const draw = () => {
        root.textContent = ''; hadItems = W.model.items().length > 0;
        root.appendChild(W.ui.pageHead('Your stylist', mode === 'ai' ? 'Outfit ideas from the clothes you already own.' : 'Put pieces together and check them as you go.',
          mode === 'ai' ? [W.ui.btn('New chat', () => { if (busy) { W.ui.toast('Wait for the current answer first.'); return; } chat = []; draft = ''; draw(); }, { icon: 'rotate', disabled: !chat.length })] : []));
        root.appendChild(h('div', { class: 'row', role: 'group', 'aria-label': 'Stylist mode' },
          W.ui.chip('AI stylist', mode === 'ai', () => { mode = 'ai'; draw(); }), W.ui.chip('Style it myself', mode === 'self', () => { mode = 'self'; draw(); })));
        const paint = mode === 'ai' ? drawChat(root) : drawBuilder(root);
        repaint = paint;
        /* New chat becomes available after the first message: refresh the head button without touching the input */
        onChat = mode === 'ai' ? () => { paint(); const b = root.querySelector('.page-head .actions .btn'); if (b) b.disabled = !chat.length; } : null;
      };
      draw();
      const off = W.store.on((coll) => { if (!['items', 'wearlogs', 'outfits'].includes(coll)) return;
        if ((W.model.items().length > 0) !== hadItems) draw(); else if (repaint) repaint(); });
      return () => { off(); onChat = null; root.classList.remove('wv-tap'); };
    }
  };
})();
