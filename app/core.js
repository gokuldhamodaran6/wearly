/* Wearly core. Shared contract for every view. See docs/CONTRACT.md. Do not edit from view files. */
(function () {
  'use strict';
  const W = window.W = { views: {}, uid: 'local', userName: '', db: null, caps: {} };

  W.CATEGORIES = ['T-shirts','Shirts','Casual shirts','Hoodies and sweaters','Pants','Trousers','Jeans','Shorts','Skirts','Dresses','Coats','Blazers','Suit sets','Traditional','Gym wear','Swimwear','Innerwear','Nightwear','Socks','Shoes','Shawls and scarves','Hats and caps','Belts','Ties','Bags','Watches and jewellery','Other'];
  W.SLOTS = { top:['T-shirts','Shirts','Casual shirts','Hoodies and sweaters','Traditional','Gym wear','Innerwear','Dresses'], bottom:['Pants','Trousers','Jeans','Shorts','Skirts','Nightwear','Swimwear'], layer:['Coats','Blazers','Suit sets','Shawls and scarves'], shoes:['Shoes'], socks:['Socks'], accessory:['Hats and caps','Belts','Ties','Bags','Watches and jewellery','Other'] };
  W.slotOf = (cat) => Object.keys(W.SLOTS).find((k) => W.SLOTS[k].includes(cat)) || 'accessory';
  W.SEASONS = ['Spring','Summer','Autumn','Winter'];
  W.OCCASIONS = ['Casual','Work','Party','Wedding','Travel','Gym','Beach','Home','Formal'];
  /* default wears before an item needs washing, by category */
  W.WEARS_BEFORE_WASH = { 'Coats':8,'Blazers':4,'Suit sets':4,'Jeans':5,'Trousers':2,'Pants':2,'Hoodies and sweaters':3,'Shawls and scarves':6,'Nightwear':3,'Skirts':2,'Traditional':2 };
  W.noWash = (cat) => ['Shoes','Hats and caps','Belts','Ties','Bags','Watches and jewellery','Other'].includes(cat);

  /* ---------- dates ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  W.today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  W.ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  W.parseYmd = (s) => { const p = String(s).split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); };
  W.daysBetween = (a, b) => Math.round((W.parseYmd(b) - W.parseYmd(a)) / 86400000);
  W.fmtDate = (s, opts) => W.parseYmd(s).toLocaleDateString(undefined, opts || { day: 'numeric', month: 'short' });
  W.newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------- store ---------- */
  const PRIVATE = ['items','outfits','wearlogs','goals','plans','trips','profile'];
  const SHARED = ['shares','feedback'];
  const cache = {}; const listeners = new Set();
  const lsKey = (c) => 'wearly:' + c;
  const lsRead = (c) => { try { const v = JSON.parse(localStorage.getItem(lsKey(c)) || '[]'); if (!Array.isArray(v)) throw new Error('bad'); return v; } catch (e) { try { const raw = localStorage.getItem(lsKey(c)); if (raw) localStorage.setItem(lsKey(c) + ':damaged', raw); } catch (e2) { /* nothing to keep */ } return []; } };
  const lsWrite = (c) => { try { localStorage.setItem(lsKey(c), JSON.stringify(cache[c])); return true; } catch (e) { return false; } };
  const failed = new Set();
  const guard = (c) => { if (failed.has(c)) { W.ui.toast('Your data did not load. Reload the page before making changes.'); throw new Error('not_loaded'); } };
  const coll = (c) => SHARED.includes(c) ? W.db.collection(c) : W.db.collection('data/users/' + W.uid + '/lists/' + c);
  const emit = (c) => listeners.forEach((fn) => { try { fn(c); } catch (e) { console.error(e); } });
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

  W.store = {
    /* sync read of the cached list (array of plain objects, each with id). Never mutate; copy first. */
    all(c) { return (cache[c] || []).slice(); },
    get(c, id) { return (cache[c] || []).find((d) => d.id === id) || null; },
    /* create or replace one doc. Returns the saved doc. */
    async put(c, doc) {
      const d = Object.assign({}, doc); if (!d.id) d.id = W.newId();
      if (!d.createdAt) d.createdAt = Date.now(); d.updatedAt = Date.now();
      guard(c);
      /* a stopped share keeps no outfit data, so nothing stays readable */
      if (c === 'shares' && d.active === false) d.outfits = [];
      const list = cache[c] = cache[c] || []; const i = list.findIndex((x) => x.id === d.id); const before = i >= 0 ? list[i] : null;
      if (i >= 0) list[i] = d; else list.push(d);
      const undo = () => { const j = list.findIndex((x) => x.id === d.id); if (j >= 0) { if (before) list[j] = before; else list.splice(j, 1); } emit(c); };
      if (W.db) { try { await coll(c).doc(d.id).set(d); } catch (e) { console.error('save failed', c, e); undo(); W.ui.toast('Could not save. Check your connection and try again.'); throw e; } }
      else if (!lsWrite(c)) { undo(); W.ui.toast('This browser is out of storage space. Remove some photos or items and try again.'); throw new Error('storage_full'); }
      emit(c); return d;
    },
    async patch(c, id, fields) { const cur = W.store.get(c, id); if (!cur) return null; return W.store.put(c, Object.assign({}, cur, fields)); },
    async remove(c, id) {
      guard(c); const prevList = (cache[c] || []).slice();
      cache[c] = prevList.filter((d) => d.id !== id);
      if (W.db) { try { await coll(c).doc(id).delete(); } catch (e) { console.error(e); cache[c] = prevList; emit(c); W.ui.toast('Could not delete. Check your connection and try again.'); throw e; } } else lsWrite(c);
      emit(c);
      /* deleting an item also removes its id from logs, outfits, plans and goals */
      if (c === 'items') { for (const k of ['wearlogs','outfits','plans','goals']) { for (const d of W.store.all(k)) { if ((d.itemIds || []).includes(id)) {
        const left = d.itemIds.filter((x) => x !== id); if (!left.length && k !== 'goals') await W.store.remove(k, d.id); else await W.store.put(k, Object.assign({}, d, { itemIds: left })); } } } }
    },
    /* re-read a collection from the server (use for shared ones before showing them) */
    async refresh(c) {
      if (!W.db) { cache[c] = lsRead(c); emit(c); return W.store.all(c); }
      try { const snap = await withTimeout(coll(c).get(), 10000); cache[c] = snap.docs.map((s) => Object.assign({}, s.data(), { id: s.id })); failed.delete(c); emit(c); }
      catch (e) { console.error('load failed', c, e); if (!cache[c]) { cache[c] = []; failed.add(c); } }
      return W.store.all(c);
    },
    /* fn(collectionName) is called after every change. Returns an unsubscribe function. */
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    loadFailed() { return Array.from(failed); },
    profile() { return W.store.get('profile', 'me') || { id: 'me', name: W.userName || '', heightCm: null, measurements: {}, skinTone: '#C68E6B', settings: {} }; },
    async saveProfile(fields) { return W.store.put('profile', Object.assign({}, W.store.profile(), fields, { id: 'me' })); }
  };

  /* ---------- derived wardrobe facts ---------- */
  W.model = {
    items(opts) { opts = opts || {}; return W.store.all('items').filter((i) => !i.archived && (opts.wishlist ? i.wishlist : (opts.includeWishlist ? true : !i.wishlist))); },
    logsFor(itemId) { return W.store.all('wearlogs').filter((l) => (l.itemIds || []).includes(itemId)); },
    wearCount(itemId) { return W.model.logsFor(itemId).length; },
    lastWorn(itemId) { const d = W.model.logsFor(itemId).map((l) => l.date).sort(); return d.length ? d[d.length - 1] : null; },
    /* days since last wear; if never worn, days since it was added */
    idleDays(item) { const lw = W.model.lastWorn(item.id); const from = lw || W.ymd(new Date(item.createdAt || Date.now())); return Math.max(0, W.daysBetween(from, W.today())); },
    unworn(days) { return W.model.items().filter((i) => W.model.idleDays(i) >= (days || 90)).sort((a, b) => W.model.idleDays(b) - W.model.idleDays(a)); },
    costPerWear(item) { const n = W.model.wearCount(item.id); return item.price && n ? item.price / n : null; },
    wearsBeforeWash(item) { return item.wearsBeforeWash || W.WEARS_BEFORE_WASH[item.category] || 1; },
    /* 'clean' | 'worn' (worn, can wear again) | 'wash' (in the laundry basket) */
    laundry(item) { return W.noWash(item.category) ? 'clean' : (item.laundry || 'clean'); },
    /* Log a wear: one wearlog doc + laundry state on each item. Returns the log. */
    async logWear(itemIds, extra) {
      const log = await W.store.put('wearlogs', Object.assign({ date: W.today(), itemIds: itemIds.slice() }, extra || {}));
      for (const id of itemIds) { const it = W.store.get('items', id); if (!it || W.noWash(it.category)) continue;
        const n = (it.wearsSinceWash || 0) + 1; await W.store.patch('items', id, { wearsSinceWash: n, laundry: n >= W.model.wearsBeforeWash(it) ? 'wash' : 'worn' }); }
      return log;
    },
    async markWashed(itemIds) { for (const id of itemIds) await W.store.patch('items', id, { laundry: 'clean', wearsSinceWash: 0 }); },
    outfitItems(outfit) { return (outfit.itemIds || []).map((id) => W.store.get('items', id)).filter(Boolean); }
  };

  /* ---------- images ---------- */
  let assets = null;
  /* without an asset store (the app on its own hosting, or signed out), photos are kept at full size in this browser's IndexedDB */
  const local = new Map(); let idbOk = false;
  const idb = (mode, fn) => new Promise((res, rej) => { let rq; try { rq = indexedDB.open('wearly-photos', 1); } catch (e) { rej(e); return; }
    rq.onupgradeneeded = () => rq.result.createObjectStore('p'); rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => { const tx = rq.result.transaction('p', mode); const out = fn(tx.objectStore('p')); tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error); }; });
  async function loadLocalPhotos() { try { await idb('readonly', (st) => { const c = st.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { local.set(cur.key, URL.createObjectURL(cur.value)); cur.continue(); } }; }); idbOk = true; } catch (e) { idbOk = false; } }
  W.img = {
    /* downscale a File/Blob to a JPEG blob with the longest side <= max */
    resize(file, max) { max = max || 900; return new Promise((res, rej) => { const url = URL.createObjectURL(file); const im = new Image();
      im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob((b) => b ? res(b) : rej(new Error('encode failed')), 'image/jpeg', 0.85); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file is not an image we can read.')); }; im.src = url; }); },
    /* store an image; returns a ref string to keep in a doc ('asset:<id>' or a data: URL) */
    async save(file, max) { const blob = await W.img.resize(file, max || 900);
      if (assets) { try { const a = await assets.upload(blob); return 'asset:' + a.id; } catch (e) { console.warn('asset upload failed, storing inline', e); } }
      if (idbOk) { try { const id = W.newId(); await idb('readwrite', (st) => st.put(blob, id)); local.set(id, URL.createObjectURL(blob)); return 'idb:' + id; } catch (e) { console.warn('photo store failed, storing inline', e); } }
      const small = await W.img.resize(file, 420); return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(small); }); },
    url(ref) { if (!ref) return ''; if (ref.indexOf('idb:') === 0) return local.get(ref.slice(4)) || ''; return ref.indexOf('asset:') === 0 ? '/_blob/' + ref.slice(6) : (ref.indexOf('data:image/') === 0 ? ref : ''); },
    async blob(ref) { const r = await fetch(W.img.url(ref)); return r.blob(); },
    async remove(ref) { if (ref && ref.indexOf('idb:') === 0) { const id = ref.slice(4); try { await idb('readwrite', (st) => st.delete(id)); } catch (e) { /* already gone */ } const u = local.get(id); if (u) URL.revokeObjectURL(u); local.delete(id); return; }
      if (assets && ref && ref.indexOf('asset:') === 0) { try { await assets.delete(ref.slice(6)); } catch (e) { /* already gone */ } } },
    /* a photo as a JPEG data URL no larger than max on its longest side (for sending to a service) */
    async dataUrl(ref, max) { const b = await W.img.resize(await W.img.blob(ref), max || 1024); return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }
  };

  /* ---------- AI (Claude). Every caller must handle W.ai.ready() === false with a manual path. ---------- */
  let sample = null, canImages = false;
  W.ai = {
    ready() { return !!sample; }, canSee() { return !!sample && canImages; },
    /* ask for JSON. images: Blob[] (optional). Throws on refusal; callers catch and fall back. */
    async json(prompt, opts) { if (!sample) throw new Error('ai_unavailable'); opts = opts || {};
      const o = { modelTier: opts.tier || 'default', cache: false }; if (opts.images && opts.images.length && canImages) o.images = opts.images;
      return sample.json(prompt, o); },
    async text(input, opts) { if (!sample) throw new Error('ai_unavailable'); opts = opts || {};
      const o = { modelTier: opts.tier || 'default', cache: false }; if (opts.onText) o.onText = opts.onText; if (opts.images && canImages) o.images = opts.images;
      const r = await sample(input, o); return r.text; }
  };

  /* ---------- UI helpers ---------- */
  const ICONS = { home:'M3 11l9-8 9 8v10H3z', hanger:'M12 7a2 2 0 1 0-2-2M12 7v3L3 17h18l-9-7', plus:'M12 5v14M5 12h14', check:'M5 12l5 5 9-10', body:'M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6M5 21c0-4 3-7 7-7s7 3 7 7', cal:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', spark:'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', users:'M9 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6M2 20c0-4 3-6 7-6s7 2 7 6M17 9a3 3 0 1 0 0-3M18 14c3 0 4 2 4 5', lock:'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', cam:'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7', search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M21 21l-4.5-4.5', trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', star:'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z', clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2', send:'M4 12l16-8-6 16-3-7z', x:'M6 6l12 12M18 6L6 18', back:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7', link:'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', target:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8', drop:'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', rotate:'M4 12a8 8 0 0 1 14-5l2 2M20 5v4h-4M20 12a8 8 0 0 1-14 5l-2-2M4 19v-4h4', download:'M12 4v11M7 11l5 5 5-5M5 20h14' };
  const GLYPH = { tee:'M30 14 L42 10 Q50 18 58 10 L70 14 L90 30 L78 42 L70 36 L70 88 L30 88 L30 36 L22 42 L10 30 Z', shirt:'M34 8 L50 16 L66 8 L84 20 L94 78 L82 80 L72 40 L72 92 L28 92 L28 40 L18 80 L6 78 L16 20 Z', kurta:'M30 10 L42 6 Q50 14 58 6 L70 10 L90 26 L80 38 L72 32 L74 92 L26 92 L28 32 L20 38 L10 26 Z', pants:'M30 8 L70 8 L74 90 L54 90 L50 36 L46 90 L26 90 Z', shorts:'M28 14 L72 14 L78 62 L54 62 L50 40 L46 62 L22 62 Z', coat:'M34 10 L50 24 L66 10 L88 24 L84 90 L58 90 L58 40 L50 30 L42 40 L42 90 L16 90 L12 24 Z', shawl:'M10 20 Q50 0 90 20 L84 84 Q50 70 16 84 Z', dress:'M38 8 L46 8 Q50 16 54 8 L62 8 L66 34 L84 92 L16 92 L34 34 Z', tank:'M32 10 L42 10 Q50 24 58 10 L68 10 L72 40 L72 90 L28 90 L28 40 Z', skirt:'M32 12 L68 12 L88 88 L12 88 Z', sock:'M40 8 L62 8 L62 56 L84 76 Q90 86 80 90 L58 90 Q40 86 40 66 Z', shoe:'M10 50 L40 46 L50 56 L88 60 Q92 70 86 72 L12 72 Z', cap:'M18 62 Q18 24 50 24 Q82 24 82 62 L96 68 Q96 74 88 74 L18 74 Z', belt:'M6 42 L70 42 L70 36 L90 36 L90 64 L70 64 L70 58 L6 58 Z', tie:'M42 8 L58 8 L62 20 L56 28 L66 74 L50 92 L34 74 L44 28 L38 20 Z', bag:'M24 38 L36 38 Q36 14 50 14 Q64 14 64 38 L76 38 L84 90 L16 90 Z', watch:'M40 6 L60 6 L62 28 Q76 36 76 50 Q76 64 62 72 L60 94 L40 94 L38 72 Q24 64 24 50 Q24 36 38 28 Z' };
  const CAT_GLYPH = { 'T-shirts':'tee','Shirts':'shirt','Casual shirts':'shirt','Hoodies and sweaters':'shirt','Pants':'pants','Trousers':'pants','Jeans':'pants','Shorts':'shorts','Skirts':'skirt','Dresses':'dress','Coats':'coat','Blazers':'coat','Suit sets':'coat','Traditional':'kurta','Gym wear':'tank','Swimwear':'shorts','Innerwear':'tank','Nightwear':'pants','Socks':'sock','Shoes':'shoe','Shawls and scarves':'shawl','Hats and caps':'cap','Belts':'belt','Ties':'tie','Bags':'bag','Watches and jewellery':'watch','Other':'tee' };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const safeHex = (c) => /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#9AA0B5';

  /* h('div', {class:'card', onclick:fn, 'aria-label':'x'}, child, 'text', [more]) -> element. Strings become text nodes (safe). */
  function h(tag, attrs) {
    const el = document.createElement(tag); attrs = attrs || {};
    for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue;
      if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else el.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v); }
    const add = (c) => { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(add); else el.appendChild(c.nodeType ? c : document.createTextNode(String(c))); };
    for (let i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  }
  function svgPath(d, size, opts) { opts = opts || {}; const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', opts.box || '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', opts.fill || 'none'); p.setAttribute('stroke', opts.stroke || 'currentColor'); p.setAttribute('stroke-width', opts.sw || 1.8); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); s.appendChild(p); return s; }

  W.ui = {
    h, safeHex,
    icon(name, size) { return svgPath(ICONS[name] || ICONS.plus, size || 20); },
    /* drawn garment for a category, in the item's colour */
    glyph(category, colorHex) { return svgPath(GLYPH[CAT_GLYPH[category] || 'tee'], '100%', { box: '0 0 100 100', fill: safeHex(colorHex), stroke: 'rgba(18,19,28,0.4)', sw: 1.5 }); },
    /* square thumbnail for an item: its photo if it has one, else the drawn garment. size in px or null for 100% */
    thumb(item, size, cls) { const t = h('div', { class: 'thumb ' + (cls || ''), style: size ? { width: size + 'px', height: size + 'px', flex: 'none' } : {} });
      const u = W.img.url(item && item.photo); if (u) t.appendChild(h('img', { src: u, alt: '', loading: 'lazy' })); else t.appendChild(W.ui.glyph(item ? item.category : 'Other', item && item.colorHex)); return t; },
    pageHead(title, sub, actions) { return h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, title), sub ? h('p', { class: 'sub' }, sub) : null), h('div', { class: 'actions' }, actions || [])); },
    btn(label, onclick, opts) { opts = opts || {}; return h('button', { type: 'button', class: 'btn ' + (opts.primary ? 'btn-primary ' : '') + (opts.cls || ''), onclick, disabled: opts.disabled, 'aria-label': opts.aria }, opts.icon ? W.ui.icon(opts.icon, 18) : null, label); },
    chip(label, on, onclick) { return h('button', { type: 'button', class: 'chip', 'aria-pressed': on ? 'true' : 'false', onclick }, label); },
    field(label, input) { return h('label', { class: 'field' }, label, input); },
    empty(text, action) { return h('div', { class: 'empty' }, h('p', {}, text), action || null); },
    spinner(label) { return h('span', { class: 'row' }, h('span', { class: 'spinner' }), label ? h('span', { class: 'muted' }, label) : null); },
    toast(msg) { const t = h('div', { class: 'toast' }, msg); document.getElementById('toasts').appendChild(t); setTimeout(() => t.remove(), 3200); },
    /* modal({title, body: element, actions: [buttons]}) -> {close()}. Esc and backdrop close it. */
    modal(o) { const root = document.getElementById('modal-root'); const prev = document.activeElement;
      const close = () => { back.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus && document.contains(prev)) prev.focus(); if (o.onClose) o.onClose(); };
      const focusables = () => Array.from(box.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((e) => !e.disabled && e.offsetParent !== null);
      const onKey = (e) => { if (root.lastElementChild !== back) return; if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); return; } if (e.key !== 'Tab') return; const f = focusables(); if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } };
      const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title }, h('div', { class: 'row spread' }, h('h2', {}, o.title), h('button', { type: 'button', class: 'btn btn-icon btn-sm', 'aria-label': 'Close', onclick: close }, W.ui.icon('x', 18))), o.body, o.actions ? h('div', { class: 'actions' }, o.actions) : null);
      const back = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(); } }, box); root.appendChild(back); document.addEventListener('keydown', onKey); setTimeout(() => { const f = focusables(); if (f.length && !box.contains(document.activeElement)) (f[1] || f[0]).focus(); }, 0); return { close, el: box }; },
    /* in-page confirm (window.confirm is blocked). Resolves true/false. */
    confirm(title, text, okLabel) { return new Promise((res) => { let done = false; const fin = (v) => { if (done) return; done = true; res(v); m.close(); };
      const m = W.ui.modal({ title, body: h('p', {}, text), onClose: () => { if (!done) { done = true; res(false); } }, actions: [W.ui.btn(okLabel || 'Confirm', () => fin(true), { primary: true }), W.ui.btn('Cancel', () => fin(false))] }); }); },
    /* hidden file input; resolves File[] (empty if cancelled) */
    pickFiles(opts) { opts = opts || {}; return new Promise((res) => { const i = h('input', { type: 'file', accept: opts.accept || 'image/*', multiple: opts.multiple, class: 'sr' }); document.body.appendChild(i);
      i.addEventListener('change', () => { res(Array.from(i.files || [])); i.remove(); }); i.addEventListener('cancel', () => { res([]); i.remove(); }); i.click(); }); },
    money(n) { return n == null || isNaN(n) ? '' : (Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  };

  /* ---------- router ---------- */
  let cleanup = null, current = null;
  W.go = (name, params) => { W.params = params || {}; if (location.hash !== '#' + name) location.hash = '#' + name; else W.render(); };
  W.render = () => {
    const name = (location.hash || '#home').slice(1); const view = W.views[name] || W.views.home; const main = document.getElementById('main');
    if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } } cleanup = null; current = name;
    main.textContent = '';
    try { cleanup = view.render(main, W.params || {}) || null; } catch (e) { console.error(e); main.appendChild(h('div', { class: 'card' }, h('h2', {}, 'This screen hit a problem'), h('p', { class: 'muted' }, String(e && e.message || e)))); }
    W.params = {};
    document.querySelectorAll('#nav a, #tabs a').forEach((a) => { if (a.getAttribute('href') === '#' + (W.views[name] ? name : 'home')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    main.scrollTop = 0; window.scrollTo(0, 0);
  };
  W.currentView = () => current;

  /* ---------- boot ---------- */
  W.boot = async () => {
    const use = (n) => (window.claude && window.claude.use) ? withTimeout(window.claude.use(n), 8000).catch(() => null) : Promise.resolve(null);
    const [db, user, a, s] = await Promise.all([use('db'), use('user'), use('assets'), use('sample')]);
    if (db && user) { try { W.uid = await user.id(); W.db = db; } catch (e) { W.db = null; } }
    if (user) { try { const me = await user.me(); W.userName = (me && (me.name || me.displayName)) || ''; } catch (e) { /* name is optional */ } }
    assets = a; sample = s; W.userApi = user;
    if (!assets) await loadLocalPhotos();
    /* AI try-on is offered only where the app is served by its own server (see server/README.md) */
    /* the try-on backend: this app's own server at api/, or a backend address handed over by the hosting page (?api=https://name.convex.site) */
    W.apiBase = 'api/'; try { const q = new URLSearchParams(location.search).get('api'); if (q && /^https:\/\/[a-z0-9-]+\.convex\.site$/.test(q)) W.apiBase = q + '/'; } catch (e) { /* keep the default */ }
    W.tryonApi = null; W.animateApi = null; if (!(window.claude && window.claude.use)) { try { const r = await withTimeout(fetch(W.apiBase + 'health', { cache: 'no-store' }), 6000); if (r.ok) { const j = await r.json(); if (j && j.tryon) W.tryonApi = { test: !!j.test, multi: !!j.multi }; W.animateApi = (j && j.animate) ? { seconds: j.animateSeconds || 5 } : null; if (j && j.ai && !sample) { /* AI through this app's own server */
        const toUrl = (b) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
        const call = async (input, o, json) => { const prompt = typeof input === 'string' ? input : (input || []).map((m) => (m.role === 'assistant' ? 'Assistant: ' : 'User: ') + m.content).join('\n\n');
          const images = []; for (const b of ((o && o.images) || [])) images.push(await toUrl(b));
          const rr = await fetch(W.apiBase + 'ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, images, json }) }); const jj = await rr.json().catch(() => ({}));
          if (!rr.ok || typeof jj.text !== 'string') throw new Error(jj.error || 'ai_failed'); return jj.text; };
        const shim = async (input, o) => { const text = await call(input, o, false); if (o && o.onText) o.onText({ text, delta: text }); return { text, truncated: false }; };
        shim.json = async (input, o) => { const t = await call(input, o, true); const m = t.match(/[\[{][\s\S]*[\]}]/); return JSON.parse(m ? m[0] : t); };
        shim.limits = async () => ({ images: !!j.vision }); sample = shim; canImages = !!j.vision; W.caps.ai = true; W.caps.vision = canImages; } } } catch (e) { /* no server here */ } }
    if (sample) { try { canImages = !!(await sample.limits()).images; } catch (e) { canImages = false; } }
    W.caps = { db: !!W.db, assets: !!assets, ai: !!sample, vision: canImages };
    await Promise.all(PRIVATE.concat(SHARED).map((c) => W.store.refresh(c)));
    /* my own shares past their end date are emptied, so their outfits stop being readable */
    for (const sh of W.store.all('shares')) { if (sh.ownerId === W.uid && sh.active !== false && sh.expires && sh.expires < W.today()) { try { await W.store.put('shares', Object.assign({}, sh, { active: false })); } catch (e) { /* retried next visit */ } } }
  };
})();
