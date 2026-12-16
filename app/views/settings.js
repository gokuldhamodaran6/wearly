/* Wearly: Privacy and data view. Owns profile.settings, export/import and every delete action. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;
  const PRIVATE = ['items', 'outfits', 'wearlogs', 'goals', 'plans', 'trips', 'profile'];
  const SENSITIVE = ['Gym wear', 'Swimwear', 'Innerwear', 'Nightwear'];
  /* most private choice first; views/trips.js and views/stylist.js read these with the same defaults */
  const DEFAULTS = { friendsCanRate: false, friendsCanSuggest: false, hideSensitiveFromSharing: true, keepBodyPhotos: false, preferCleanClothes: true, unwornDays: 90 };
  const MAX_IMPORT_CHARS = 6000000, MAX_DOCS = 3000, MAX_DOC_CHARS = 700000;
  const ID_OK = /^[A-Za-z0-9_-]{1,80}$/;

  const TOGGLES = [
    ['friendsCanRate', 'Friends can rate my outfits', 'People who open an outfit or trip you shared can give each outfit 1 to 5 stars. Off: new shares are view only.'],
    ['friendsCanSuggest', 'Friends can suggest changes', 'People who open a share can send you a suggestion or a question. You choose whether to accept it. Needs rating to be on.'],
    ['hideSensitiveFromSharing', 'Leave private categories out of shares', SENSITIVE.join(', ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) + ' are left out of anything you share unless you add them yourself.'],
    ['keepBodyPhotos', 'Keep my body photos', 'On: body photos you add for try-on stay saved in your profile. Off: they are used once and not kept.'],
    ['preferCleanClothes', 'Suggest clean clothes only', 'The stylist skips items that are in the wash when it picks outfits.']
  ];

  if (!document.getElementById('wv-tap-style')) document.head.appendChild(h('style', { id: 'wv-tap-style' }, 'body:has(#main.wv-tap) :is(.chip,.btn-sm){min-height:44px}'));
  if (!document.getElementById('settings-style')) {
    document.head.appendChild(h('style', { id: 'settings-style' },
      '.settings-opt{display:flex;gap:14px;align-items:center;justify-content:space-between;padding:12px 0;border-top:1px solid var(--tile)}' +
      '.settings-opt:first-of-type{border-top:0}.settings-opt>div{min-width:0;flex:1}' +
      '.settings-switch{flex:none;min-width:76px;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid var(--muted);background:#fff;color:var(--ink);font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px}' +
      '.settings-switch::before{content:"";width:10px;height:10px;border-radius:50%;border:2px solid currentColor}' +
      '.settings-switch[aria-pressed="true"]{background:var(--brand);border-color:var(--brand);color:#fff}' +
      '.settings-switch[aria-pressed="true"]::before{background:currentColor}' +
      '.settings-switch:disabled{opacity:.55;cursor:not-allowed}' +
      '.settings-counts{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px}' +
      '.settings-count{background:var(--tile);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:4px}' +
      '.settings-count .stat{font-size:24px}' +
      '.settings-fact{display:flex;gap:10px;align-items:flex-start}.settings-fact svg{flex:none;margin-top:2px;color:var(--brand)}' +
      '.settings-danger{border-color:var(--danger)}.settings-json{font-family:ui-monospace,monospace;font-size:12px;min-height:220px}' +
      '.settings-num{max-width:110px}' +
      '.settings-wide{white-space:normal;text-align:left;justify-content:flex-start;padding:8px 18px}.settings-wide svg{flex:none}'));
  }

  /* ---------- pure helpers ---------- */
  const settings = () => Object.assign({}, DEFAULTS, W.store.profile().settings || {});
  const clampDays = (v) => { const n = Math.round(Number(v)); return isFinite(n) ? Math.min(365, Math.max(30, n)) : DEFAULTS.unwornDays; };
  const myShares = () => W.store.all('shares').filter((s) => s.ownerId === W.uid);
  const isLive = (s) => s.active !== false && !(s.expires && s.expires < W.today());
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  async function saveSettings(fields) { await W.store.saveProfile({ settings: Object.assign(settings(), fields) }); }

  /* profile.face (the avatar likeness) is checked before it is counted or imported: 468 landmarks x 3 numbers, an image ref, plain colours.
     Returns a clean copy with only the known fields, or null. */
  function cleanFace(f) {
    const hexOk = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
    if (!f || typeof f !== 'object' || Array.isArray(f) || !Array.isArray(f.lm) || f.lm.length !== 1404 || !f.lm.every((n) => typeof n === 'number' && isFinite(n))) return null;
    if (typeof f.texture !== 'string' || !W.img.url(f.texture) || !hexOk(f.skinSampled) || !(f.hair == null || hexOk(f.hair))) return null;
    const q = f.quality && typeof f.quality === 'object' ? f.quality : {}, n = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    return { v: 1, texture: f.texture, lm: f.lm.slice(), skinSampled: f.skinSampled, hair: f.hair == null ? null : f.hair,
      quality: { level: q.level === 'good' ? 'good' : 'low', eyeSpanPx: n(q.eyeSpanPx), yaw: n(q.yaw), pitch: n(q.pitch), roll: n(q.roll), score: n(q.score) },
      createdAt: /^\d{4}-\d{2}-\d{2}$/.test(f.createdAt || '') ? f.createdAt : W.today() };
  }

  function counts() {
    const p = W.store.profile();
    return [
      ['Items', W.store.all('items').length], ['Outfits', W.store.all('outfits').length], ['Wear logs', W.store.all('wearlogs').length],
      ['Plans', W.store.all('plans').length], ['Goals', W.store.all('goals').length], ['Trips', W.store.all('trips').length],
      ['Active shares', myShares().filter(isLive).length], ['Body photos', (p.bodyPhotos || []).length], ['Face likeness', cleanFace(p.face) ? 1 : 0]
    ];
  }

  function buildExport() {
    const collections = {};
    PRIVATE.forEach((c) => { collections[c] = W.store.all(c); });
    return JSON.stringify({ app: 'wearly', version: 1, exportedAt: new Date().toISOString(), collections }, null, 1);
  }

  /* Returns {docs: {coll: [doc]}, total, skipped, ignored: [names]} or throws Error with a plain message. */
  function parseImport(text) {
    if (!text.trim()) throw new Error('Paste the data you copied from Wearly first.');
    if (text.length > MAX_IMPORT_CHARS) throw new Error('That is too large to import here. Import it in smaller parts, one list at a time.');
    let data; try { data = JSON.parse(text); } catch (e) { throw new Error('That is not valid JSON. Paste the full text exactly as it was copied.'); }
    const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    if (!isObj(data)) throw new Error('This does not look like a Wearly export. It should start with { and contain your lists.');
    const src = isObj(data.collections) ? data.collections : data;
    const out = { docs: {}, total: 0, skipped: 0, ignored: [] };
    Object.keys(src).forEach((c) => {
      if (!PRIVATE.includes(c)) { if (Array.isArray(src[c])) out.ignored.push(c); return; }
      if (!Array.isArray(src[c])) return;
      const seen = new Set(), list = [];
      src[c].slice(0, MAX_DOCS).forEach((raw) => {
        if (!isObj(raw) || typeof raw.id !== 'string' || !ID_OK.test(raw.id) || seen.has(raw.id) || (c === 'profile' && raw.id !== 'me')) { out.skipped++; return; }
        const d = {}; Object.keys(raw).forEach((k) => { if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') d[k] = raw[k]; });
        if (JSON.stringify(d).length > MAX_DOC_CHARS) { out.skipped++; return; }
        if (c === 'items') {
          if (!W.CATEGORIES.includes(d.category)) d.category = 'Other';
          d.colorHex = W.ui.safeHex(d.colorHex); d.name = String(d.name == null ? '' : d.name).slice(0, 120) || 'Imported item';
          d.price = typeof d.price === 'number' && isFinite(d.price) ? d.price : null;
          ['season', 'occasion'].forEach((k) => { d[k] = Array.isArray(d[k]) ? d[k].filter((x) => typeof x === 'string') : []; });
        }
        if (Array.isArray(d.itemIds) || c === 'wearlogs' || c === 'outfits' || c === 'plans') d.itemIds = (Array.isArray(d.itemIds) ? d.itemIds : []).filter((x) => typeof x === 'string' && ID_OK.test(x));
        if (c === 'wearlogs' && !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) { out.skipped++; return; }
        if (c === 'profile') {
          if (!isObj(d.settings)) d.settings = {}; if (!isObj(d.measurements)) d.measurements = {};
          d.bodyPhotos = Array.isArray(d.bodyPhotos) ? d.bodyPhotos.filter((x) => typeof x === 'string') : [];
          d.skinTone = W.ui.safeHex(d.skinTone); d.name = String(d.name == null ? '' : d.name).slice(0, 40);
          d.face = cleanFace(d.face);   /* a likeness that does not pass the checks is dropped, the rest of the profile is kept */
        }
        seen.add(d.id); list.push(d);
      });
      out.skipped += Math.max(0, src[c].length - MAX_DOCS);
      if (list.length) { out.docs[c] = list; out.total += list.length; }
    });
    if (!out.total) throw new Error('Nothing to import was found. The data needs lists such as "items" or "outfits" whose entries each have an id.');
    return out;
  }

  /* run an async action from a button: disable, show a spinner, catch errors */
  async function run(btn, fn, failMsg) {
    if (btn.disabled) return;
    const kids = Array.from(btn.childNodes); btn.disabled = true; btn.textContent = ''; btn.appendChild(W.ui.spinner('Working'));
    try { await fn(); } catch (e) { console.error(e); W.ui.toast(failMsg || 'That did not work. Check your connection and try again.'); }
    finally { btn.textContent = ''; kids.forEach((k) => btn.appendChild(k)); btn.disabled = false; }
  }
  async function inBatches(list, fn) { for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(fn)); }
  const removeAll = (c, docs) => inBatches(docs, (d) => W.store.remove(c, d.id).catch(() => null));
  const removeImages = (refs) => inBatches(Array.from(new Set(refs.filter((r) => typeof r === 'string' && r))), (r) => W.img.remove(r));

  /* ---------- view ---------- */
  W.views.settings = {
    render(root) {
      let alive = true;
      const fact = (icon, title, text) => h('div', { class: 'settings-fact' }, W.ui.icon(icon, 20), h('div', {}, h('p', { class: 'strong' }, title), h('p', { class: 'muted' }, text)));

      /* profile */
      const nameIn = h('input', { type: 'text', maxlength: '40', autocomplete: 'nickname', value: W.store.profile().name || '' });
      const saveNameBtn = W.ui.btn('Save name', () => run(saveNameBtn, async () => {
        const name = nameIn.value.trim().slice(0, 40);
        if (!name) { W.ui.toast('Type a name first. Friends see it on what you share.'); nameIn.focus(); return; }
        await W.store.saveProfile({ name });
        const stale = myShares().filter((s) => s.ownerName !== name);
        await inBatches(stale, (s) => W.store.patch('shares', s.id, { ownerName: name }));
        W.ui.toast('Name saved');
      }), { primary: true });
      nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveNameBtn.click(); });
      const profileCard = h('section', { class: 'card' }, h('h2', {}, 'Profile'),
        W.ui.field('Display name', nameIn),
        h('p', { class: 'muted small' }, 'This is the name friends see on outfits and trips you share. Nothing else from your profile is shown to them.'),
        h('div', { class: 'row' }, saveNameBtn));

      /* controls */
      const switches = {};
      const optRows = TOGGLES.map(([key, title, desc]) => {
        const tId = 'settings-t-' + key, sId = 'settings-s-' + key;
        const state = h('span', { id: sId }, 'Off');
        const btn = h('button', { type: 'button', class: 'settings-switch', 'aria-pressed': 'false', 'aria-labelledby': tId + ' ' + sId, 'aria-describedby': 'settings-d-' + key }, state);
        btn.addEventListener('click', async () => {
          if (btn.disabled) return; const next = !settings()[key]; btn.disabled = true;
          try {
            const photos = (W.store.profile().bodyPhotos || []).slice();
            if (key === 'keepBodyPhotos' && !next && photos.length) {
              if (!(await W.ui.confirm('Stop keeping body photos?', plural(photos.length, 'saved body photo', 'saved body photos') + ' will be deleted now. Your measurements and 3D figure stay. This cannot be undone.', 'Delete photos'))) return;
              await removeImages(photos);
              await W.store.saveProfile({ bodyPhotos: [], settings: Object.assign(settings(), { keepBodyPhotos: false }) });
              W.ui.toast('Body photos deleted');
            } else await saveSettings({ [key]: next });
            /* turning rating or suggestions off also lowers what existing shares allow, so the choice holds for friends too */
            if (!next && (key === 'friendsCanRate' || key === 'friendsCanSuggest') && W.caps.db) {
              await W.store.refresh('shares');
              const lower = myShares().filter((s) => key === 'friendsCanRate' ? s.permission !== 'view' : s.permission === 'suggest');
              await inBatches(lower, (s) => W.store.patch('shares', s.id, { permission: key === 'friendsCanRate' ? 'view' : 'rate' }));
              if (lower.length) W.ui.toast(plural(lower.length, 'share', 'shares') + ' changed to ' + (key === 'friendsCanRate' ? 'view only' : 'view and rate'));
            }
          } catch (e) { console.error(e); W.ui.toast('Could not save that setting. Try again.'); }
          finally { btn.disabled = false; syncControls(); }
        });
        switches[key] = { btn, state };
        return h('div', { class: 'settings-opt' }, h('div', {}, h('p', { class: 'strong', id: tId }, title), h('p', { class: 'muted small', id: 'settings-d-' + key }, desc)), btn);
      });
      const daysIn = h('input', { type: 'number', min: '30', max: '365', step: '1', inputmode: 'numeric', class: 'settings-num', value: String(clampDays(settings().unwornDays)) });
      daysIn.addEventListener('change', async () => {
        const n = clampDays(daysIn.value); daysIn.value = String(n);
        if (n === clampDays(settings().unwornDays)) return;
        try { await saveSettings({ unwornDays: n }); W.ui.toast('Items count as not worn for a long time after ' + n + ' days'); }
        catch (e) { console.error(e); W.ui.toast('Could not save that number. Try again.'); }
      });
      const controlsCard = h('section', { class: 'card' }, h('h2', {}, 'Your controls'), h('div', {}, optRows,
        h('div', { class: 'settings-opt' }, h('div', {}, W.ui.field('Days before an item counts as not worn for a long time', daysIn),
          h('p', { class: 'muted small', style: { marginTop: '6px' } }, 'Between 30 and 365. Used for the unworn lists.')))));
      function syncControls() {
        const s = settings();
        TOGGLES.forEach(([key]) => { const on = !!s[key]; switches[key].btn.setAttribute('aria-pressed', on ? 'true' : 'false'); switches[key].state.textContent = on ? 'On' : 'Off'; });
        if (document.activeElement !== daysIn) daysIn.value = String(clampDays(s.unwornDays));
        if (document.activeElement !== nameIn && !nameIn.value.trim()) nameIn.value = W.store.profile().name || '';
      }

      /* where data lives */
      const c = W.caps || {};
      const livesCard = h('section', { class: 'card' }, h('h2', {}, 'Where your data lives'),
        c.db ? fact('lock', 'Saved to your private space', 'Your closet, wear log, plans, goals, trips and profile are saved in this app\'s database under your own account, separate from other people\'s.')
          : fact('lock', 'Saved only in this browser', 'Your data is kept in this browser on this device. It will not appear on your other devices, and clearing the browser\'s data removes it. Copy your data below to keep a backup.'),
        c.assets ? fact('cam', 'Photos are stored as files', 'Photos you add are shrunk and saved as image files next to your data.')
          : fact('cam', 'Photos are stored inside your data', 'File storage is not available here, so photos are shrunk to a small size and saved inside your records.'),
        c.ai ? fact('spark', c.vision ? 'AI features are available' : 'AI features are available for text only',
          (c.vision ? 'Photos you add on the Add screen are sent to Claude to recognise the pieces. Other photos and wardrobe details are sent only when you press an AI button, for that one request.' : 'Wardrobe details are sent to Claude only when you press an AI button. Photos cannot be read by the AI here, so you fill in item details by hand.') + ' Nothing is sent in the background.')
          : fact('spark', 'AI features are not available', 'Nothing is sent to an AI. Everything in Wearly can still be done by hand.'),
        fact('users', 'What other people can see', 'Only outfits and trips you choose to share. A share is a snapshot, and anyone who can open this app can read it while it is active. Nothing else is shared.'));

      /* your data */
      const countsEl = h('div', { class: 'settings-counts' });
      function drawCounts() { countsEl.textContent = ''; counts().forEach(([label, n]) => countsEl.appendChild(h('div', { class: 'settings-count' }, h('span', { class: 'stat' }, String(n)), h('span', { class: 'muted small' }, label)))); }

      function showJson(json) {
        const ta = h('textarea', { class: 'settings-json', readonly: true, 'aria-label': 'All my Wearly data as JSON' }); ta.value = json;
        const note = h('p', { class: 'small muted', 'aria-live': 'polite' });
        const copy = W.ui.btn('Copy', () => run(copy, async () => {
          ta.focus(); ta.select(); let ok = false;
          try { await navigator.clipboard.writeText(json); ok = true; } catch (e) { try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } }
          note.textContent = ok ? 'Copied. Paste it somewhere safe to keep a backup.' : 'Your browser did not allow copying automatically. The text is selected: copy it with your keyboard or the copy menu.';
        }), { primary: true, icon: 'download' });
        const m = W.ui.modal({ title: 'Your data', body: h('div', { class: 'col' }, h('p', { class: 'muted' }, 'This is everything Wearly holds for you, as plain text. Copy it and paste it somewhere safe. It contains only your own records.'), h('label', { class: 'field' }, 'Your data', ta), note),
          actions: [copy, W.ui.btn('Select all', () => { ta.focus(); ta.select(); }), W.ui.btn('Done', () => m.close())] });
        ta.focus(); ta.select();
      }
      const copyBtn = W.ui.btn('Export my data', () => {
        let json; try { json = buildExport(); } catch (e) { console.error(e); W.ui.toast('Could not prepare your data. Reload the page and try again.'); return; }
        showJson(json);
      }, { icon: 'download' });

      function openImport() {
        const ta = h('textarea', { class: 'settings-json', spellcheck: 'false', placeholder: 'Paste the text you copied with "Copy all my data"' });
        const msg = h('p', { class: 'small', role: 'alert', style: { color: 'var(--danger)' } });
        const go = W.ui.btn('Check and import', () => run(go, async () => {
          msg.textContent = '';
          let parsed; try { parsed = parseImport(ta.value); } catch (e) { msg.textContent = e.message; ta.focus(); return; }
          /* a likeness whose picture cannot be loaded (deleted, or stored as a file on another account) is left out: the face shape alone is of no use */
          const impFace = (parsed.docs.profile || []).filter((d) => d.face); let faceLeftOut = false;
          for (const d of impFace) { const loads = await new Promise((res) => { const im = new Image(), t = setTimeout(() => res(false), 8000); im.onload = () => { clearTimeout(t); res(im.naturalWidth > 0); }; im.onerror = () => { clearTimeout(t); res(false); }; im.src = W.img.url(d.face.texture); });
            if (!loads) { d.face = null; faceLeftOut = true; } }
          const parts = PRIVATE.filter((k) => parsed.docs[k]).map((k) => k === 'profile' ? 'your profile' : parsed.docs[k].length + ' ' + (k === 'wearlogs' ? 'wear logs' : k));
          const ok = await W.ui.confirm('Import this data?', 'This adds ' + parts.join(', ') + '. Entries that already exist with the same id are replaced by the imported version.' +
            (parsed.skipped ? ' ' + plural(parsed.skipped, 'entry', 'entries') + ' will be skipped because they are not valid.' : '') +
            (faceLeftOut ? ' Your face likeness is left out because its picture is no longer stored. You can build it again in My body.' : '') +
            (parsed.ignored.length ? ' Lists Wearly does not import are ignored: ' + parsed.ignored.slice(0, 6).join(', ') + '.' : ''), 'Import');
          if (!ok) return;
          const oldFace = W.store.profile().face, oldTex = oldFace && oldFace.texture;
          for (const k of PRIVATE) if (parsed.docs[k]) await inBatches(parsed.docs[k], (d) => W.store.put(k, d));
          const nowFace = W.store.profile().face;   /* an imported profile replaces the likeness: do not leave the old face picture behind */
          if (parsed.docs.profile && oldTex && oldTex !== (nowFace && nowFace.texture)) await removeImages([oldTex]);
          m.close(); W.ui.toast('Imported ' + plural(parsed.total, 'entry', 'entries'));
        }, 'The import stopped part way. Check your connection and import the same data again.'), { primary: true });
        const m = W.ui.modal({ title: 'Import data', body: h('div', { class: 'col' }, h('p', { class: 'muted' }, 'Paste data that was copied from Wearly. It is checked before anything is saved. Photos stored as files on another account are not included in a copy.'), h('label', { class: 'field' }, 'Data to import', ta), msg),
          actions: [go, W.ui.btn('Cancel', () => m.close())] });
        ta.focus();
      }

      const stopBtn = W.ui.btn('Stop all sharing', () => run(stopBtn, async () => {
        await W.store.refresh('shares');
        const live = myShares().filter((s) => s.active !== false);
        if (!live.length) { W.ui.toast('You are not sharing anything right now.'); return; }
        if (!(await W.ui.confirm('Stop all sharing?', plural(live.length, 'share', 'shares') + ' will be turned off. Friends will no longer be able to open them. You can share again later.', 'Stop sharing'))) return;
        await inBatches(live, (s) => W.store.patch('shares', s.id, { active: false }));
        W.ui.toast('All sharing stopped');
      }), { icon: 'lock' });

      /* what is shared: every active share with its own stop action */
      const sharesEl = h('div', {});
      function drawShares() {
        sharesEl.textContent = '';
        const live = myShares().filter(isLive).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        if (!live.length) { sharesEl.appendChild(h('p', { class: 'muted' }, W.caps.db ? 'Nothing is shared right now.' : 'Nothing is shared. Sharing is not available while your data is saved on this device only.')); return; }
        const PERM = { view: 'View only', rate: 'View and rate', suggest: 'Rate and suggest' };
        live.forEach((s) => { const stop = W.ui.btn('Stop sharing', () => run(stop, async () => {
            if (!(await W.ui.confirm('Stop sharing this?', '"' + (s.title || 'Shared outfits') + '" will be turned off. Friends will no longer be able to open it.', 'Stop sharing'))) return;
            await W.store.patch('shares', s.id, { active: false }); W.ui.toast('Sharing stopped');
          }), { cls: 'btn-sm', aria: 'Stop sharing ' + (s.title || 'shared outfits') });
          sharesEl.appendChild(h('div', { class: 'list-row', style: { flexWrap: 'wrap' } }, h('div', { style: { flex: '1 1 160px', minWidth: '0' } },
            h('p', { class: 'strong', style: { overflowWrap: 'anywhere' } }, s.title || 'Shared outfits'),
            h('p', { class: 'muted small' }, (PERM[s.permission] || PERM.view) + ' · ' + (s.expires ? 'ends ' + W.fmtDate(s.expires, { day: 'numeric', month: 'short', year: 'numeric' }) : 'no end date'))), stop)); });
      }
      const sharedCard = h('section', { class: 'card' }, h('h2', {}, 'What is shared'), sharesEl);

      const dataCard = h('section', { class: 'card' }, h('h2', {}, 'Your data'), countsEl,
        h('p', { class: 'muted small' }, 'A copy is plain text (JSON) with every private list. Keep it somewhere safe: it contains your measurements, your face likeness (the measured face shape and its picture reference) and any photos stored inside your records.'),
        h('div', { class: 'row' }, copyBtn, W.ui.btn('Import data', openImport, { icon: 'plus' }), stopBtn));

      /* danger zone */
      const delBodyBtn = W.ui.btn('Delete body photos and measurements', () => run(delBodyBtn, async () => {
        const p = W.store.profile(); const n = (p.bodyPhotos || []).length;
        if (!(await W.ui.confirm('Delete body photos and measurements?', 'This removes ' + plural(n, 'body photo', 'body photos') + ', your height, build, skin tone and measurements' + (p.face ? ', and your face likeness (the saved face picture and face shape)' : '') + '. The 3D figure goes back to a standard shape and a plain face. This cannot be undone.', 'Delete'))) return;
        await removeImages((p.bodyPhotos || []).concat(p.face && p.face.texture));
        await W.store.saveProfile({ bodyPhotos: [], measurements: {}, heightCm: null, build: null, skinTone: '#C68E6B', face: null });
        W.ui.toast('Body photos and measurements deleted');
      }), { cls: 'btn-danger settings-wide', icon: 'trash' });

      const delWearBtn = W.ui.btn('Delete all wear history', () => run(delWearBtn, async () => {
        const logs = W.store.all('wearlogs');
        if (!logs.length) { W.ui.toast('There is no wear history to delete.'); return; }
        if (!(await W.ui.confirm('Delete all wear history?', plural(logs.length, 'wear log', 'wear logs') + ' and their photos will be removed. Wear counts, cost per wear and unworn lists start again from zero. Laundry status on your items stays as it is. This cannot be undone.', 'Delete history'))) return;
        await removeImages(logs.map((l) => l.photo));
        await removeAll('wearlogs', logs);
        W.ui.toast('Wear history deleted');
      }), { cls: 'btn-danger', icon: 'trash' });

      async function deleteEverything() {
        await Promise.all(['shares', 'feedback'].map((k) => W.store.refresh(k)));
        const shares = myShares(), ids = new Set(shares.map((s) => s.id));
        const fb = W.store.all('feedback').filter((f) => ids.has(f.shareId) || f.uid === W.uid);
        const p = W.store.profile(); const refs = (p.bodyPhotos || []).slice(); if (p.face) refs.push(p.face.texture);
        W.store.all('items').forEach((i) => refs.push(i.photo)); W.store.all('wearlogs').forEach((l) => refs.push(l.photo));
        shares.forEach((s) => (s.outfits || []).forEach((o) => ((o && o.items) || []).forEach((i) => refs.push(i && i.photo))));
        await removeAll('feedback', fb); await removeAll('shares', shares);
        for (const k of PRIVATE) await removeAll(k, W.store.all(k));
        await removeImages(refs);
        await Promise.all(PRIVATE.concat(['shares', 'feedback']).map((k) => W.store.refresh(k)));
        const left = PRIVATE.reduce((n, k) => n + W.store.all(k).length, 0) + myShares().length + W.store.all('feedback').filter((f) => f.uid === W.uid).length;
        if (alive) { nameIn.value = W.store.profile().name || ''; }
        W.ui.toast(left ? plural(left, 'entry', 'entries') + ' could not be deleted. Check your connection and press Delete everything again.' : 'Everything has been deleted');
        return left;
      }
      function openDeleteAll() {
        const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
        const go = W.ui.btn('Delete everything', () => run(go, async () => { if (input.value.trim() !== 'DELETE') return; const left = await deleteEverything(); if (left) { msg.textContent = plural(left, 'entry', 'entries') + ' could not be deleted. Check your connection, then press Delete everything again.'; return; } m.close(); if (alive) { syncControls(); drawShares(); } },
          'Deleting stopped part way. Check your connection and try again.'), { cls: 'btn-danger', icon: 'trash', disabled: true });
        const msg = h('p', { role: 'alert', style: { color: 'var(--danger)' } });
        input.addEventListener('input', () => { go.disabled = input.value.trim() !== 'DELETE'; });
        const m = W.ui.modal({ title: 'Delete everything?', body: h('div', { class: 'col' },
          h('p', {}, 'This removes your items and their photos, outfits, wear history, plans, goals, trips, profile, body model, face likeness and body photos. It also removes everything you shared, the feedback on it, and feedback you gave to others.'),
          h('p', { class: 'strong' }, 'This cannot be undone. Copy your data first if you want a backup.'),
          W.ui.field('Type DELETE to confirm', input), msg), actions: [go, W.ui.btn('Cancel', () => m.close())] });
        input.focus();
      }

      const dangerCard = h('section', { class: 'card settings-danger' }, h('h2', {}, 'Danger zone'),
        h('p', { class: 'muted' }, 'These actions remove data for good. Each one asks you to confirm first.'),
        h('div', { class: 'col' }, delBodyBtn, delWearBtn, W.ui.btn('Delete everything', openDeleteAll, { cls: 'btn-danger', icon: 'trash' })));

      const aboutCard = h('section', { class: 'card' }, h('h2', {}, 'About sharing'),
        h('p', {}, 'Your wardrobe is private until you share something. When you share an outfit or a trip from Friends, Wearly saves a snapshot of just those outfits: item names, categories, colours and photos.'),
        h('p', {}, 'Prices, measurements, body photos, your wear history and the rest of your closet are never part of a share. Changing an item later does not change a snapshot.'),
        h('p', {}, 'A share can be read by people who are signed in and can open this app. You can set an end date, turn one share off in Friends, or stop all of them here.'),
        h('div', { class: 'row' }, W.ui.btn('Go to Friends', () => W.go('trips'), { icon: 'users' })));

      root.appendChild(W.ui.pageHead('Privacy and data', 'Private wardrobe, full control'));
      root.appendChild(h('div', { class: 'grid cols-auto' }, h('div', { class: 'col', style: { gap: '16px' } }, profileCard, controlsCard, aboutCard), h('div', { class: 'col', style: { gap: '16px' } }, livesCard, sharedCard, dataCard, dangerCard)));
      root.classList.add('wv-tap');
      drawCounts(); syncControls(); drawShares();
      if (W.caps.db) W.store.refresh('shares').catch(() => {});

      const off = W.store.on((coll) => { if (!alive) return; drawCounts(); if (coll === 'profile') syncControls(); if (coll === 'shares') drawShares(); });
      return () => { alive = false; off(); root.classList.remove('wv-tap'); };
    }
  };
})();
