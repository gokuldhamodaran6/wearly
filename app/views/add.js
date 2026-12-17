/* Wearly view: add (#add). Add clothes, shoes, socks and accessories to the closet or the wishlist. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;
  const DEFAULT_HEX = '#9aa0b5';
  const BASIC = [['Black', 20, 20, 24], ['White', 245, 245, 245], ['Grey', 140, 142, 150], ['Navy', 28, 36, 84], ['Blue', 45, 95, 200], ['Red', 200, 40, 40], ['Green', 50, 130, 70], ['Yellow', 235, 205, 60], ['Orange', 230, 130, 40], ['Pink', 235, 140, 175], ['Purple', 120, 70, 170], ['Brown', 110, 72, 45], ['Beige', 220, 200, 170]];

  function addStyles() {
    if (document.getElementById('add-styles')) return;
    const css = '.add-zone{border:2px dashed var(--muted);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:12px;align-items:center;text-align:center;background:var(--tile)}' +
      '.add-zone.add-over{border-color:var(--brand);background:var(--brand-t)}' +
      '.add-draft{display:grid;grid-template-columns:140px minmax(0,1fr);gap:16px;align-items:start}' +
      '.add-prev{width:140px;aspect-ratio:1/1}' +
      '.add-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}' +
      '.add-wide{grid-column:1/-1}' +
      '.add-f{display:flex;flex-direction:column;gap:4px;min-width:0}' +
      '.add-err{color:var(--danger);font-size:12px;font-weight:500}' +
      '.add-msg-err{color:var(--danger);font-weight:500}.add-msg-err:empty{display:none}' +
      '.add-chip{min-height:44px}' +
      '.add-file{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}' +
      '.field input.add-color{padding:4px;cursor:pointer}' +
      '@media (max-width:600px){.add-draft{grid-template-columns:minmax(0,1fr)}.add-prev{width:96px}}';
    document.head.appendChild(h('style', { id: 'add-styles' }, css));
  }

  const toHex = (r, g, b) => '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
  function nearestName(hex) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    let best = '', bd = Infinity;
    BASIC.forEach((c) => { const d = (c[1] - r) * (c[1] - r) + (c[2] - g) * (c[2] - g) + (c[3] - b) * (c[3] - b); if (d < bd) { bd = d; best = c[0]; } });
    return best;
  }
  /* most common colour in the middle half of the picture; resolves a hex string or null */
  function dominantHex(url) {
    return new Promise((res) => {
      const im = new Image();
      im.onload = () => {
        try {
          const n = 40, c = document.createElement('canvas'); c.width = n; c.height = n;
          const ctx = c.getContext('2d');
          ctx.drawImage(im, im.width * 0.25, im.height * 0.25, im.width * 0.5, im.height * 0.5, 0, 0, n, n);
          const px = ctx.getImageData(0, 0, n, n).data, buckets = {};
          let top = null;
          for (let i = 0; i < px.length; i += 4) {
            if (px[i + 3] < 128) continue;
            const k = (px[i] >> 4) + '.' + (px[i + 1] >> 4) + '.' + (px[i + 2] >> 4);
            const bk = buckets[k] || (buckets[k] = { n: 0, r: 0, g: 0, b: 0 });
            bk.n++; bk.r += px[i]; bk.g += px[i + 1]; bk.b += px[i + 2];
            if (!top || bk.n > top.n) top = bk;
          }
          res(top ? toHex(top.r / top.n, top.g / top.n, top.b / top.n) : null);
        } catch (e) { res(null); }
      };
      im.onerror = () => res(null);
      im.src = url;
    });
  }

  function aiPrompt() {
    return 'You are helping someone catalogue their wardrobe. Look at the photo and describe the single main wearable item in it ' +
      '(clothing, shoes, socks, bag, jewellery, watch, hat or other accessory).\n' +
      'Reply with strict JSON only, no other text, in exactly this shape:\n' +
      '{"name": string, "category": string, "color": string, "colorHex": string, "pattern": string, "fabric": string, "season": [string], "occasion": [string]}\n' +
      'Rules:\n' +
      '- name: a short plain name of at most 6 words, for example the colour plus the type of item. No brand guesses.\n' +
      '- category: exactly one of: ' + W.CATEGORIES.join(' | ') + '\n' +
      '- color: one or two plain words for the main colour.\n' +
      '- colorHex: the main colour as #RRGGBB.\n' +
      '- pattern: one or two words such as Plain, Striped, Checked, Floral, Printed.\n' +
      '- fabric: your best guess in one or two words, or "" if you cannot tell.\n' +
      '- season: zero or more of: ' + W.SEASONS.join(' | ') + '\n' +
      '- occasion: zero or more of: ' + W.OCCASIONS.join(' | ') + '\n' +
      'If the photo does not show an item a person can wear, reply with exactly {"notClothing": true}.';
  }
  /* AI output is untrusted: keep only values that pass the checks */
  function cleanAi(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    if (r.notClothing === true) return { notClothing: true };
    const str = (v, max) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
    const one = (v, allowed) => { const s = str(v, 60).toLowerCase(); return allowed.find((a) => a.toLowerCase() === s) || ''; };
    const many = (v, allowed) => Array.isArray(v) ? allowed.filter((a) => v.some((x) => typeof x === 'string' && x.trim().toLowerCase() === a.toLowerCase())) : [];
    const hex = str(r.colorHex, 7);
    const out = { name: str(r.name, 80), category: one(r.category, W.CATEGORIES), color: str(r.color, 30), colorHex: W.ui.safeHex(hex) === hex ? hex.toLowerCase() : '',
      pattern: str(r.pattern, 40), fabric: str(r.fabric, 40), season: many(r.season, W.SEASONS), occasion: many(r.occasion, W.OCCASIONS) };
    const any = out.name || out.category || out.color || out.colorHex || out.pattern || out.fabric || out.season.length || out.occasion.length;
    return any ? out : null;
  }

  /* a photo of a person or of several pieces: list every wearable item, where it is, and whether it is already in the closet */
  function scanPrompt(closet) {
    return 'You are helping someone catalogue their wardrobe. Look at the photo and list every separate wearable item you can see: each piece of clothing, shoes, bag, hat, jewellery, watch or other accessory ' +
      '(at most 8, largest first). If a person is wearing them, list each garment separately (for example shirt, jacket, trousers, shoes). Never describe the person.\n' +
      'The person already owns the items in this JSON list (their closet): ' + JSON.stringify(closet) + '\n' +
      'Reply with strict JSON only, in exactly this shape:\n' +
      '{"garments": [{"name": string, "category": string, "color": string, "colorHex": string, "pattern": string, "fabric": string, "season": [string], "occasion": [string], "box": [x0, y0, x1, y1], "matchId": string or null}]}\n' +
      'Rules:\n- name: short plain name of at most 6 words. No brand guesses.\n- category: exactly one of: ' + W.CATEGORIES.join(' | ') + '\n' +
      '- colorHex: the main colour as #RRGGBB.\n- season: zero or more of: ' + W.SEASONS.join(' | ') + '\n- occasion: zero or more of: ' + W.OCCASIONS.join(' | ') + '\n' +
      '- box: where that item is in the photo, as fractions of the width and height from the top-left corner (0 to 1), tight around the item.\n' +
      '- matchId: the id of the closet item that is the SAME piece (same type of item, same colour and same pattern). Use null unless you are confident; a similar item is not a match.\n' +
      'If the photo shows nothing a person can wear, reply with exactly {"garments": []}.';
  }
  function cleanScan(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.garments)) return null;
    return r.garments.slice(0, 8).map((g) => { const c = cleanAi(g); if (!c || c.notClothing) return null;
      const b = Array.isArray(g.box) && g.box.length === 4 ? g.box.map(Number) : null; const okBox = b && b.every((v) => isFinite(v) && v >= -0.05 && v <= 1.05) && b[2] - b[0] > 0.04 && b[3] - b[1] > 0.04;
      c.box = okBox ? b.map((v) => Math.max(0, Math.min(1, v))) : null; c.matchId = typeof g.matchId === 'string' ? g.matchId : null; return c; }).filter(Boolean);
  }
  function cropFile(file, box, name) {
    return new Promise((res) => { const u = URL.createObjectURL(file), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); let x0 = 0, y0 = 0, x1 = im.width, y1 = im.height;
        if (box) { const px = (box[2] - box[0]) * 0.07, py = (box[3] - box[1]) * 0.07; x0 = Math.max(0, (box[0] - px) * im.width); y0 = Math.max(0, (box[1] - py) * im.height); x1 = Math.min(im.width, (box[2] + px) * im.width); y1 = Math.min(im.height, (box[3] + py) * im.height); }
        const w = Math.max(8, Math.round(x1 - x0)), hh = Math.max(8, Math.round(y1 - y0)), k = Math.min(1, 1200 / Math.max(w, hh)); const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(hh * k);
        c.getContext('2d').drawImage(im, x0, y0, w, hh, 0, 0, c.width, c.height); c.toBlob((b) => { if (!b) { res(file); return; } try { res(new File([b], name + '.jpg', { type: 'image/jpeg' })); } catch (e) { b.name = name + '.jpg'; res(b); } }, 'image/jpeg', 0.9); };
      im.onerror = () => { URL.revokeObjectURL(u); res(file); }; im.src = u; });
  }

  /* ---------- on-device clothing detector (used where no AI service is connected) ----------
     An open clothes-segmentation model runs in the browser and labels each region of the photo (top, trousers, dress, shoes ...).
     Each region becomes a cut-out of that piece on white, with its type and colour. Nothing is uploaded. */
  const SEG_LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
  const SEG_MODEL = 'Xenova/segformer_b2_clothes';
  const SEG_MAP = { 'upper-clothes': ['T-shirts', 'top'], 'pants': ['Trousers', 'trousers'], 'skirt': ['Skirts', 'skirt'], 'dress': ['Dresses', 'dress'], 'hat': ['Hats and caps', 'hat'], 'belt': ['Belts', 'belt'], 'bag': ['Bags', 'bag'], 'scarf': ['Shawls and scarves', 'scarf'], 'left-shoe': ['Shoes', 'shoes'], 'right-shoe': ['Shoes', 'shoes'] };
  let segmenter = null;
  const localDetectOk = () => !(window.claude && window.claude.use) && typeof WebAssembly === 'object';
  async function loadSegmenter(onStep) {
    if (window.__wearlySegmenter) return window.__wearlySegmenter;            /* test hook */
    if (!segmenter) segmenter = (async () => { const lib = await import(SEG_LIB); onStep('Downloading the clothing detector. This happens once and can take a minute.');
      return lib.pipeline('image-segmentation', SEG_MODEL); })().catch((e) => { segmenter = null; throw e; });
    return segmenter;
  }
  async function localScan(file, onStep) {
    const small = await W.img.resize(file, 768); const url = URL.createObjectURL(small);
    try {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const seg = await loadSegmenter(onStep); onStep('Finding each piece in the photo');
      const out = await seg(url); const w = im.naturalWidth, hh = im.naturalHeight;
      const base = document.createElement('canvas'); base.width = w; base.height = hh; const bx = base.getContext('2d'); bx.drawImage(im, 0, 0); const src = bx.getImageData(0, 0, w, hh).data;
      const groups = {};                                                   /* category -> merged mask (left and right shoe become one piece) */
      const skin = { leg: new Uint8Array(w * hh), arm: new Uint8Array(w * hh) }; let person = false;
      (out || []).forEach((r) => { const key = String(r.label || '').toLowerCase(); if (/^(face|hair)$/.test(key)) person = true; const m = r.mask; const part = /-leg$/.test(key) ? 'leg' : /-arm$/.test(key) ? 'arm' : null; const map = SEG_MAP[key] || (part ? [part, part] : null); if (!map || !m || !m.data) return;
        const ch = m.channels || 1, mw = m.width, mh = m.height; const g = part ? { mask: skin[part] } : (groups[map[0]] || (groups[map[0]] = { cat: map[0], word: map[1], mask: new Uint8Array(w * hh) }));
        for (let y = 0; y < hh; y++) { const my = Math.min(mh - 1, Math.floor(y * mh / hh)); for (let x = 0; x < w; x++) { const mx = Math.min(mw - 1, Math.floor(x * mw / w)); if (m.data[(my * mw + mx) * ch] > 127) g.mask[y * w + x] = 1; } } });
      /* keep only the main connected part of each mask (drops stray patches such as socks labelled as trousers); shoes keep both */
      const mainPart = (mask, keepTwo) => { const lab = new Int32Array(w * hh), sizes = [0]; let cur = 0; const st = [];
        for (let i0 = 0; i0 < w * hh; i0++) { if (!mask[i0] || lab[i0]) continue; cur++; let n = 0; lab[i0] = cur; st.push(i0);
          while (st.length) { const i = st.pop(); n++; const x = i % w; if (x > 0 && mask[i - 1] && !lab[i - 1]) { lab[i - 1] = cur; st.push(i - 1); } if (x < w - 1 && mask[i + 1] && !lab[i + 1]) { lab[i + 1] = cur; st.push(i + 1); } if (i >= w && mask[i - w] && !lab[i - w]) { lab[i - w] = cur; st.push(i - w); } if (i < w * hh - w && mask[i + w] && !lab[i + w]) { lab[i + w] = cur; st.push(i + w); } }
          sizes.push(n); }
        const big = Math.max.apply(null, sizes); const floor = big * (keepTwo ? 0.25 : 0.6); for (let i = 0; i < w * hh; i++) if (mask[i] && sizes[lab[i]] < floor) mask[i] = 0; };
      const extent = (mask) => { let top = hh, bot = -1, n = 0; for (let i = 0; i < w * hh; i++) if (mask[i]) { n++; const y = (i - i % w) / w; if (y < top) top = y; if (y > bot) bot = y; } return { top, bot, n }; };
      /* the main colour is the most common one, not the average (a red and blue shirt is not brown) */
      const mainColours = (mask) => { const bins = new Map(); let n = 0; for (let i = 0; i < w * hh; i++) { if (!mask[i]) continue; n++; const key = (src[i * 4] >> 5) << 6 | (src[i * 4 + 1] >> 5) << 3 | (src[i * 4 + 2] >> 5); const b = bins.get(key) || [0, 0, 0, 0]; b[0]++; b[1] += src[i * 4]; b[2] += src[i * 4 + 1]; b[3] += src[i * 4 + 2]; bins.set(key, b); }
        const byName = new Map(); bins.forEach((b) => { const hex = '#' + [b[1], b[2], b[3]].map((v) => Math.round(v / b[0]).toString(16).padStart(2, '0')).join(''); const nm = nearestName(hex) || 'Grey'; const e = byName.get(nm) || { name: nm, n: 0, r: 0, g: 0, b: 0 }; e.n += b[0]; e.r += b[1]; e.g += b[2]; e.b += b[3]; byName.set(nm, e); });
        const list = Array.from(byName.values()).sort((a, b) => b.n - a.n).map((e) => ({ name: e.name, share: e.n / n, hex: '#' + [e.r, e.g, e.b].map((v) => Math.round(v / e.n).toString(16).padStart(2, '0')).join('') })); return list; };
      const pieces = []; const shoesExt = groups.Shoes ? extent(groups.Shoes.mask) : null; const legExt = extent(skin.leg), armExt = extent(skin.arm);
      for (const k of Object.keys(groups)) { const g = groups[k]; mainPart(g.mask, g.cat === 'Shoes'); let n = 0, x0 = w, y0 = hh, x1 = 0, y1 = 0;
        for (let i = 0; i < w * hh; i++) { if (!g.mask[i]) continue; n++; const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (n < w * hh * 0.012) continue;                                  /* too small to be a real piece */
        if (g.cat === 'Trousers') { const end = Math.max(shoesExt ? shoesExt.top : -1, legExt.bot); const short = end > y1 ? (y1 - y0) / (end - y0) < 0.62 : (y1 - y0) / Math.max(1, x1 - x0) < 1.15; if (short) { g.cat = 'Shorts'; g.word = 'shorts'; } }
        if (g.cat === 'T-shirts' && person && armExt.n < n * 0.05) { g.cat = 'Shirts'; g.word = 'long-sleeve top'; }
        const cols = mainColours(g.mask); const hex = cols[0].hex; const two = cols[1] && cols[1].share >= 0.22 && cols[1].name !== cols[0].name; const colour = two ? cols[0].name + ' and ' + cols[1].name.toLowerCase() : cols[0].name;
        const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.06); const cw = x1 - x0 + 1 + pad * 2, chh = y1 - y0 + 1 + pad * 2;
        const c = document.createElement('canvas'); c.width = cw; c.height = chh; const cx = c.getContext('2d'); cx.fillStyle = '#FFFFFF'; cx.fillRect(0, 0, cw, chh);
        const cut = cx.createImageData(x1 - x0 + 1, y1 - y0 + 1);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x, o = ((y - y0) * (x1 - x0 + 1) + (x - x0)) * 4; const on = g.mask[i]; cut.data[o] = on ? src[i * 4] : 255; cut.data[o + 1] = on ? src[i * 4 + 1] : 255; cut.data[o + 2] = on ? src[i * 4 + 2] : 255; cut.data[o + 3] = 255; }
        cx.putImageData(cut, pad, pad);
        const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92)); if (!blob) continue; let crop; try { crop = new File([blob], g.word + '.jpg', { type: 'image/jpeg' }); } catch (e) { crop = blob; }
        pieces.push({ name: (colour ? colour + ' ' : '') + g.word, category: g.cat, color: colour || '', colorHex: hex, pattern: two ? 'Multicolour' : '', fabric: '', season: [], occasion: [], box: null, matchId: null, crop, area: n, cutout: true }); }
      pieces.sort((a, b) => b.area - a.area);
      /* a piece of the same type and nearly the same colour already in the closet counts as a likely match */
      const rgb = (h6) => [1, 3, 5].map((i) => parseInt(h6.slice(i, i + 2), 16));
      pieces.forEach((p) => { const a = rgb(p.colorHex); let best = null, bd = 70; W.model.items().forEach((it) => { if (it.category !== p.category || !/^#[0-9a-fA-F]{6}$/.test(it.colorHex || '')) return; const q = rgb(it.colorHex); const d = Math.abs(a[0] - q[0]) + Math.abs(a[1] - q[1]) + Math.abs(a[2] - q[2]); if (d < bd) { bd = d; best = it.id; } }); p.matchId = best; });
      return pieces;
    } finally { URL.revokeObjectURL(url); }
  }

  W.views.add = {
    render(root, params) {
      addStyles();
      let alive = true, wishlist = !!(params && params.wishlist), saved = 0, allBusy = false;
      const drafts = [];
      const canSee = W.ai.canSee();
      const plural = (n) => n + (n === 1 ? ' item' : ' items');

      /* ---------- step 1: where it goes and how to add ---------- */
      const chipCloset = W.ui.chip('Closet', !wishlist, () => setMode(false));
      const chipWish = W.ui.chip('Wishlist (want to buy)', wishlist, () => setMode(true));
      chipCloset.classList.add('add-chip'); chipWish.classList.add('add-chip');
      const modeHint = h('p', { class: 'muted small' });
      const pickBtn = W.ui.btn('Choose photos', choose, { primary: true, icon: 'cam' });
      const zone = h('div', { class: 'add-zone' },
        W.ui.icon('cam', 28),
        h('p', { class: 'strong' }, 'Drop photos here, or choose them from your device'),
        h('p', { class: 'muted small' }, 'A photo of one item, or a photo of you wearing an outfit: the app finds each piece.'),
        h('div', { class: 'row', style: { justifyContent: 'center' } }, pickBtn, W.ui.btn('Add without a photo', () => addDraft(null), { icon: 'plus' })));
      const pickMsg = h('p', { class: 'add-msg-err', role: 'alert' });
      const picker = h('div', { class: 'card' },
        h('div', { class: 'col', style: { gap: '8px' } }, h('h2', {}, 'Where does it go?'),
          h('div', { class: 'row', role: 'group', 'aria-label': 'Add to' }, chipCloset, chipWish), modeHint),
        zone, pickMsg,
        h('p', { class: 'muted small' }, canSee
          ? 'Each photo you add here is sent to an AI service to find every piece in it and check it against your closet. Pieces you already own are shown with their match. New pieces are added to your closet automatically with their type; you can undo or edit each one.'
          : localDetectOk() ? 'Each photo you add is checked on this device: the app finds each piece, cuts it out, and adds it to your closet with its type and colour. The first photo downloads the detector, which can take a minute.'
          : 'Automatic details are not available here. Wearly picks the main colour from each photo and you fill in the rest.'));

      const queueTitle = h('h2', {});
      const fillAllBtn = canSee ? W.ui.btn('Fill all from photos', fillAll, { icon: 'spark' }) : null;
      const saveAllBtn = W.ui.btn('Save all', saveAll, { primary: true, icon: 'check' });
      const queueStatus = h('div', { role: 'status', 'aria-live': 'polite' });
      const queueHead = h('div', { class: 'col' }, h('div', { class: 'row spread' }, queueTitle, h('div', { class: 'row' }, fillAllBtn, saveAllBtn)), queueStatus);
      const queue = h('div', { class: 'col', style: { gap: '16px' } });
      const found = h('div', { class: 'col', style: { gap: '16px' } }); const urls = [];
      const done = h('div', { class: 'card' });

      root.appendChild(W.ui.pageHead('Add to your closet', 'Clothes, shoes, socks, accessories: anything you wear.'));
      root.appendChild(picker); root.appendChild(done); root.appendChild(found); root.appendChild(queueHead); root.appendChild(queue);

      function layout() {
        const finished = drafts.length === 0 && saved > 0;
        picker.style.display = finished ? 'none' : '';
        done.style.display = finished ? '' : 'none';
        queueHead.style.display = drafts.length ? '' : 'none';
        queueTitle.textContent = plural(drafts.length) + ' to review';
        modeHint.textContent = wishlist ? 'New items go to your wishlist. They stay out of outfits until you own them.' : 'New items go to your closet.';
        if (fillAllBtn) { fillAllBtn.disabled = allBusy || !drafts.some((d) => d.file); fillAllBtn.style.display = drafts.some((d) => d.file) ? '' : 'none'; }
        saveAllBtn.disabled = allBusy || !drafts.length;
        if (finished) {
          done.textContent = '';
          done.appendChild(h('h2', {}, 'Saved ' + plural(saved)));
          done.appendChild(h('p', { class: 'muted' }, 'You can edit details any time from your closet.'));
          done.appendChild(h('div', { class: 'row' }, W.ui.btn('Go to my closet', () => W.go('closet'), { primary: true, icon: 'hanger' }),
            W.ui.btn('Add more', () => { saved = 0; layout(); pickBtn.focus(); }, { icon: 'plus' })));
        }
      }
      function setMode(on) {
        wishlist = on;
        chipCloset.setAttribute('aria-pressed', on ? 'false' : 'true'); chipWish.setAttribute('aria-pressed', on ? 'true' : 'false');
        drafts.forEach((d) => d.applyMode()); layout();
      }
      async function choose() {
        pickBtn.disabled = true;
        try { await addFiles(await W.ui.pickFiles({ multiple: true })); }
        catch (e) { W.ui.toast('Could not open the photo picker. Try again.'); }
        if (alive) pickBtn.disabled = false;
      }
      /* can the browser actually decode this file as a picture? (a renamed PDF or a damaged file cannot) */
      const readable = (f) => new Promise((res) => {
        if (!f || typeof f.type !== 'string' || f.type.indexOf('image/') !== 0) { res(false); return; }
        const u = URL.createObjectURL(f), im = new Image();
        im.onload = () => { URL.revokeObjectURL(u); res(im.width > 0 && im.height > 0); };
        im.onerror = () => { URL.revokeObjectURL(u); res(false); };
        im.src = u;
      });
      async function addFiles(files) {
        if (!alive || !files || !files.length) return;
        pickMsg.textContent = '';
        const bad = [];
        for (const f of files) {
          const ok = await readable(f);
          if (!alive) return;
          if (ok) { if (canSee || localDetectOk()) scanPhoto(f); else addDraft(f); } else bad.push(String((f && f.name) || 'A file').slice(0, 60));
        }
        if (bad.length) pickMsg.textContent = (bad.length === 1 ? bad[0] + ' is not an image the app can read, so no item was made for it.'
          : bad.length + ' files are not images the app can read, so no items were made for them: ' + bad.join(', ') + '.') + ' Use a JPG or PNG photo, or add the item without a photo.';
      }

      /* ---------- scan a photo: find each piece, match it to the closet, make drafts only for new pieces ---------- */
      async function scanPhoto(file) {
        const card = h('div', { class: 'card' }, W.ui.spinner('Looking at ' + String(file.name || 'your photo').slice(0, 50) + ': finding each piece and checking your closet'));
        found.appendChild(card);
        let list = null; const onDevice = !canSee;
        try { if (onDevice) list = await localScan(file, (t) => { if (alive) { card.textContent = ''; card.appendChild(W.ui.spinner(t)); } });
          else { const closet = W.model.items({ includeWishlist: false }).slice(0, 250).map((i) => ({ id: i.id, name: i.name, category: i.category, color: i.color || '', pattern: i.pattern || '' }));
            list = cleanScan(await W.ai.json(scanPrompt(closet), { images: [await W.img.resize(file, 1100)] })); } } catch (e) { console.error(e); }
        if (!alive) return;
        if (!list) { card.remove(); const d = addDraft(file); setStatus(d, 'err', 'The photo could not be checked automatically. Fill in the details yourself, or press "Fill details from photo".'); return; }
        if (!list.length) { card.textContent = ''; card.appendChild(h('p', {}, 'Nothing wearable was found in ' + String(file.name || 'this photo').slice(0, 50) + '.')); card.appendChild(h('div', { class: 'row' }, W.ui.btn('Add it anyway', () => { card.remove(); addDraft(file); }), W.ui.btn('Dismiss', () => card.remove()))); return; }
        const matched = [], fresh = [];
        for (const g of list) { const it = g.matchId && W.store.get('items', g.matchId); const crop = g.crop || await cropFile(file, list.length > 1 || g.box ? g.box : null, (g.name || 'item').replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 40) || 'item');
          if (!alive) return; if (it && !it.archived && !it.wishlist) matched.push({ g, it, crop }); else fresh.push({ g, crop }); }
        card.textContent = '';
        card.appendChild(h('h2', {}, 'Found ' + list.length + (list.length === 1 ? ' piece' : ' pieces') + ' in this photo'));
        card.appendChild(h('p', { class: 'muted' }, matched.length + ' already in your closet, ' + fresh.length + ' new' + (onDevice ? '. Found on this device by type and colour: a top is filed under T-shirts, and a match is only a likely one. Check each, and edit the type or name in your closet.' : '. The app compared type, colour and pattern; check each match yourself.')));
        const asNew = (m, row) => { row.remove(); const d = addDraft(m.crop); applyAi(d, m.g); setStatus(d, '', 'Added as a new piece. Check the details, then save.'); };
        matched.forEach((m) => { const u = URL.createObjectURL(m.crop); urls.push(u);
          const row = h('div', { class: 'list-row', style: { flexWrap: 'wrap' } }, h('div', { class: 'thumb', style: { width: '72px', height: '72px', flex: 'none' } }, h('img', { src: u, alt: 'From your photo: ' + m.g.name })),
            h('span', { class: 'small muted' }, 'matches'), W.ui.thumb(m.it, 72),
            h('div', { class: 'col', style: { gap: '2px', flex: '1 1 160px' } }, h('span', { class: 'strong' }, m.it.name), h('span', { class: 'small muted' }, m.it.category + ' · already in your closet'), h('span', { class: 'badge badge-ok', style: { alignSelf: 'flex-start' } }, 'In your closet')),
            W.ui.btn('Not the same, add as new', () => asNew(m, row), { cls: 'btn-sm' }));
          m.row = row; card.appendChild(row); });
        if (matched.length) { const logBtn = W.ui.btn('Log these ' + matched.length + ' as worn today', async () => { logBtn.disabled = true; try { const ids = matched.filter((m) => m.row && m.row.isConnected).map((m) => m.it.id); if (!ids.length) { logBtn.remove(); return; } await W.model.logWear(ids); W.ui.toast('Logged as worn today'); logBtn.remove(); } catch (e) { logBtn.disabled = false; } }, { icon: 'check' });
          card.appendChild(h('div', { class: 'row' }, logBtn)); }
        /* new pieces with a clear name and type go straight into the closet; anything unclear waits for you as a card */
        for (const f of fresh) {
          if (!wishlist && f.g.name && f.g.category) {
            try { const photo = await W.img.save(f.crop); const it = await W.store.put('items', { name: f.g.name, category: f.g.category, color: f.g.color || '', colorHex: f.g.colorHex || '#9aa0b5', pattern: f.g.pattern || '', fabric: f.g.fabric || '', size: '', price: null, season: f.g.season || [], occasion: f.g.occasion || [], photo, wishlist: false, link: '', notes: '', laundry: 'clean', wearsSinceWash: 0, wearsBeforeWash: null, archived: false, cutout: !!f.g.cutout });
              if (!alive) return; saved++;
              const row = h('div', { class: 'list-row', style: { flexWrap: 'wrap' } }, W.ui.thumb(it, 72), h('div', { class: 'col', style: { gap: '2px', flex: '1 1 160px' } }, h('span', { class: 'strong' }, it.name), h('span', { class: 'small muted' }, it.category + (it.color ? ' · ' + it.color : '')), h('span', { class: 'badge badge-ok', style: { alignSelf: 'flex-start' } }, 'Added to your closet')),
                W.ui.btn('Undo', async (e) => { e.currentTarget.disabled = true; try { await W.store.remove('items', it.id); await W.img.remove(photo); saved = Math.max(0, saved - 1); row.remove(); } catch (err) { e.currentTarget.disabled = false; } }, { cls: 'btn-sm' }));
              card.appendChild(row); continue; } catch (e) { console.error(e); }
          }
          const d = addDraft(f.crop); applyAi(d, f.g); setStatus(d, '', 'New: not in your closet yet. Check the details, then save.');
        }
        if (fresh.length) card.appendChild(h('div', { class: 'row' }, W.ui.btn('See my closet', () => W.go('closet'), { cls: 'btn-sm', icon: 'hanger' })));
        if (!fresh.length) card.appendChild(h('p', { class: 'small muted' }, 'Nothing new to add from this photo.'));
        card.appendChild(h('div', { class: 'row' }, W.ui.btn('Dismiss', () => card.remove(), { cls: 'btn-sm' })));
      }

      /* ---------- drag and drop (anywhere on this screen) ---------- */
      const hasFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0;
      const onOver = (e) => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('add-over'); } };
      const onLeave = (e) => { if (!root.contains(e.relatedTarget)) zone.classList.remove('add-over'); };
      const onDrop = (e) => { if (!hasFiles(e)) return; e.preventDefault(); zone.classList.remove('add-over'); addFiles(Array.from(e.dataTransfer.files || [])); };
      root.addEventListener('dragover', onOver); root.addEventListener('dragleave', onLeave); root.addEventListener('drop', onDrop);

      /* ---------- one draft card ---------- */
      function addDraft(file) {
        const d = { id: W.newId(), file, url: file ? URL.createObjectURL(file) : '', inputs: {}, errs: {}, touched: {}, season: [], occasion: [], chips: { season: {}, occasion: {} }, busy: false, photoRef: null, gone: false };
        const errId = (k) => 'add-' + d.id + '-' + k;
        const wrap = (key, label, input, wide) => {
          const err = h('span', { class: 'add-err', id: errId(key) });
          d.inputs[key] = input; d.errs[key] = err; input.setAttribute('aria-describedby', errId(key));
          const mark = () => { d.touched[key] = true; setErr(d, key, ''); };
          input.addEventListener('input', mark); input.addEventListener('change', mark);
          return h('div', { class: 'add-f' + (wide ? ' add-wide' : '') }, W.ui.field(label, input), err);
        };
        const text = (key, label, max, extra) => wrap(key, label, h('input', Object.assign({ type: 'text', maxlength: max, autocomplete: 'off' }, extra || {})));
        const chipRow = (key, label, list) => h('div', { class: 'add-f add-wide' }, h('span', { class: 'small muted strong' }, label),
          h('div', { class: 'row', role: 'group', 'aria-label': label }, list.map((v) => {
            const c = W.ui.chip(v, false, () => { d.touched[key] = true; const i = d[key].indexOf(v); if (i >= 0) d[key].splice(i, 1); else d[key].push(v); c.setAttribute('aria-pressed', i >= 0 ? 'false' : 'true'); });
            c.classList.add('add-chip'); d.chips[key][v] = c; return c; })));

        const cat = h('select', { 'aria-required': 'true' }, h('option', { value: '' }, 'Choose a category'), W.CATEGORIES.map((c) => h('option', { value: c }, c)));
        const prev = h('div', { class: 'thumb add-prev' });
        d.drawPreview = () => { if (d.file) return; prev.textContent = ''; prev.appendChild(W.ui.glyph(d.inputs.category.value || 'Other', d.inputs.colorHex.value)); };
        const wears = h('input', { type: 'number', min: 1, max: 99, step: 1, inputmode: 'numeric' });
        d.syncWears = () => { const c = cat.value, no = !!c && W.noWash(c); wears.disabled = no; if (no) wears.value = '';
          wears.placeholder = no ? 'Not washed' : (c ? 'Usually ' + ((W.WEARS_BEFORE_WASH || {})[c] || 1) : ''); };
        const linkField = wrap('link', 'Store link (optional)', h('input', { type: 'url', maxlength: 500, placeholder: 'https://', autocomplete: 'off', inputmode: 'url' }), true);
        const form = h('div', { class: 'add-form' },
          text('name', 'Name (required)', 80, { 'aria-required': 'true' }),
          wrap('category', 'Category (required)', cat),
          text('color', 'Colour', 30),
          wrap('colorHex', 'Colour swatch', h('input', { type: 'color', class: 'add-color', value: DEFAULT_HEX })),
          text('pattern', 'Pattern', 40), text('fabric', 'Fabric', 40), text('size', 'Size', 20),
          wrap('price', 'Price', h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal' })),
          wrap('wears', 'Wears before wash', wears),
          chipRow('season', 'Season', W.SEASONS), chipRow('occasion', 'Occasion', W.OCCASIONS),
          linkField,
          wrap('notes', 'Notes', h('textarea', { maxlength: 500, rows: 2 }), true));
        cat.addEventListener('change', () => { d.drawPreview(); d.syncWears(); });
        d.inputs.colorHex.addEventListener('input', d.drawPreview);
        if (d.file) prev.appendChild(h('img', { src: d.url, alt: 'Photo of the item you are adding' })); else d.drawPreview();

        d.status = h('div', { role: 'status', 'aria-live': 'polite' });
        d.fillBtn = (canSee && file) ? W.ui.btn('Fill details from photo', () => fillOne(d), { icon: 'spark' }) : null;
        d.saveBtn = W.ui.btn('', () => saveOne(d, true), { primary: true, icon: 'check' });
        d.saveLabel = document.createTextNode(''); d.saveBtn.appendChild(d.saveLabel);
        d.removeBtn = h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Remove this item from the list', onclick: () => askRemove(d) }, W.ui.icon('trash', 18));
        d.applyMode = () => { linkField.style.display = wishlist ? '' : 'none'; d.saveLabel.nodeValue = wishlist ? 'Save to wishlist' : 'Save to closet'; };
        d.el = h('div', { class: 'card' },
          h('div', { class: 'row spread', style: { flexWrap: 'nowrap' } }, h('span', { class: 'muted small add-file' }, file ? file.name : 'No photo'), d.removeBtn),
          h('div', { class: 'add-draft' }, prev, form), d.status, h('div', { class: 'row' }, d.fillBtn, d.saveBtn));
        d.applyMode(); d.syncWears();
        drafts.push(d); queue.appendChild(d.el); layout();

        if (file && !canSee) {
          dominantHex(d.url).then((hex) => {
            if (!alive || d.gone) return;
            if (hex && !d.touched.colorHex) { d.inputs.colorHex.value = hex; if (!d.touched.color && !d.inputs.color.value) d.inputs.color.value = nearestName(hex); }
            if (!d.busy && !d.status.firstChild) setStatus(d, '', hex ? 'Colour picked from the photo. Check it, then fill in the name, category and the rest.' : 'Fill in the name and category, then save.');
          });
        }
        return d;
      }
      function setErr(d, key, msg) { d.errs[key].textContent = msg || ''; if (msg) d.inputs[key].setAttribute('aria-invalid', 'true'); else d.inputs[key].removeAttribute('aria-invalid'); }
      function setStatus(d, kind, content) {
        d.status.textContent = '';
        if (!content) return;
        d.status.appendChild(typeof content === 'string' ? h('p', { class: kind === 'err' ? 'add-msg-err' : 'muted' }, content) : content);
      }
      function setBusy(d, on, label) {
        d.busy = on; d.saveBtn.disabled = on; d.removeBtn.disabled = on; if (d.fillBtn) d.fillBtn.disabled = on;
        if (on) setStatus(d, '', W.ui.spinner(label));
      }
      function dropDraft(d, keepPhoto) {
        d.gone = true;
        if (d.url) URL.revokeObjectURL(d.url);
        if (!keepPhoto && d.photoRef) W.img.remove(d.photoRef).catch(() => {});
        const i = drafts.indexOf(d); if (i >= 0) drafts.splice(i, 1);
        if (d.el.parentNode) d.el.remove();
        layout();
      }
      async function askRemove(d) {
        if (d.busy) return;
        const typed = d.inputs.name.value.trim();
        if (typed && !(await W.ui.confirm('Remove this item?', '"' + typed + '" has not been saved. The details you typed will be lost.', 'Remove'))) return;
        if (alive && !d.gone && !d.busy) dropDraft(d, false);
      }

      /* ---------- fill from photo ---------- */
      function applyAi(d, r) {
        let n = 0;
        ['name', 'category', 'color', 'colorHex', 'pattern', 'fabric'].forEach((k) => {
          if (!r[k] || d.touched[k]) return;
          d.inputs[k].value = r[k]; setErr(d, k, ''); n++;
        });
        ['season', 'occasion'].forEach((k) => {
          if (!r[k].length || d.touched[k]) return;
          d[k] = r[k].slice(); n++;
          Object.keys(d.chips[k]).forEach((v) => d.chips[k][v].setAttribute('aria-pressed', d[k].indexOf(v) >= 0 ? 'true' : 'false'));
        });
        d.drawPreview(); d.syncWears();
        return n;
      }
      async function fillOne(d) {
        if (d.busy || d.gone || !d.file || !canSee) return false;
        setBusy(d, true, 'Reading the photo');
        let ok = false, msg = '', kind = 'err';
        try {
          const blob = await W.img.resize(d.file, 768);
          const r = cleanAi(await W.ai.json(aiPrompt(), { images: [blob] }));
          if (!r) msg = 'Could not work out the details from this photo. Fill them in yourself, or try again.';
          else if (r.notClothing) msg = 'This photo does not look like something you can wear. Remove it, or fill in the details yourself if it is.';
          else { ok = true; kind = ''; msg = applyAi(d, r) ? 'Details filled from the photo. Check them, then save.' : 'Nothing was changed, because you had already filled these fields in.';
            if (!d.inputs.category.value) msg += ' The category could not be worked out, so choose it yourself.'; }
        } catch (e) {
          const m = String((e && e.message) || '');
          msg = m === 'ai_unavailable' ? 'Auto-fill is not available right now. Fill in the details yourself.'
            : (m.indexOf('not an image') >= 0 ? 'This file could not be read as a photo. Remove it and try another one.' : 'Could not read the photo this time. Try again, or fill in the details yourself.');
        }
        if (!alive || d.gone) return ok;
        setBusy(d, false); setStatus(d, kind, msg);
        return ok;
      }

      /* ---------- save ---------- */
      function validate(d, focus) {
        const v = (k) => d.inputs[k].value.trim(), bad = [];
        const fail = (k, msg) => { setErr(d, k, msg); bad.push(k); };
        ['name', 'category', 'price', 'wears', 'link'].forEach((k) => setErr(d, k, ''));
        if (!v('name')) fail('name', 'Give this item a name.');
        if (W.CATEGORIES.indexOf(d.inputs.category.value) < 0) fail('category', 'Choose a category.');
        let price = null, wearsN = null, link = '';
        const pi = d.inputs.price, wi = d.inputs.wears;
        if (pi.value !== '' || (pi.validity && pi.validity.badInput)) { price = Number(pi.value); if (pi.value === '' || !isFinite(price) || price < 0) fail('price', 'Enter a price of 0 or more, or leave it empty.'); }
        if (!wi.disabled && (wi.value !== '' || (wi.validity && wi.validity.badInput))) { wearsN = Number(wi.value); if (wi.value === '' || !Number.isInteger(wearsN) || wearsN < 1 || wearsN > 99) fail('wears', 'Enter a whole number from 1 to 99, or leave it empty.'); }
        if (wishlist && v('link')) {
          let u = null; try { u = new URL(v('link')); } catch (e) { u = null; }
          if (!u || u.protocol !== 'https:' || !u.hostname) fail('link', 'Use a full link that starts with https://'); else link = u.href;
        }
        if (bad.length) { if (focus) d.inputs[bad[0]].focus(); return null; }
        const hex = d.inputs.colorHex.value;
        return { name: v('name'), category: d.inputs.category.value, color: v('color'), colorHex: W.ui.safeHex(hex) === hex ? hex.toUpperCase() : DEFAULT_HEX.toUpperCase(),
          pattern: v('pattern'), fabric: v('fabric'), size: v('size'), price, season: W.SEASONS.filter((s) => d.season.indexOf(s) >= 0), occasion: W.OCCASIONS.filter((o) => d.occasion.indexOf(o) >= 0),
          wishlist, link, notes: v('notes'), laundry: 'clean', wearsSinceWash: 0, wearsBeforeWash: wearsN, archived: false };
      }
      async function saveOne(d, single) {
        if (d.busy || d.gone) return false;
        const fields = validate(d, single);
        if (!fields) { setStatus(d, 'err', 'Some details need fixing before this can be saved.'); return false; }
        setBusy(d, true, 'Saving');
        let ok = false, msg = '';
        try {
          if (d.file && !d.photoRef) d.photoRef = await W.img.save(d.file);
          fields.photo = d.photoRef || null;
          await W.store.put('items', fields);
          ok = true;
        } catch (e) {
          const m = String((e && e.message) || '');
          msg = m.indexOf('not an image') >= 0 || m.indexOf('encode') >= 0
            ? 'This photo could not be read, so nothing was saved. Remove it and try another photo, or add the item without one.'
            : 'Could not save this item. Check your connection and try again. Your details are still here.';
        }
        if (!alive) return ok;
        if (ok) {
          saved++;
          if (single) W.ui.toast('Saved "' + fields.name + '" to your ' + (fields.wishlist ? 'wishlist' : 'closet'));
          dropDraft(d, true);
        } else { setBusy(d, false); setStatus(d, 'err', msg); }
        return ok;
      }

      /* ---------- whole queue ---------- */
      async function runAll(label, pick, step, summary) {
        if (allBusy) return;
        allBusy = true; layout();
        const list = drafts.filter(pick); let okN = 0, i = 0;
        for (const d of list) {
          i++;
          if (!alive) return;
          if (d.gone || d.busy) continue;
          queueStatus.textContent = ''; queueStatus.appendChild(W.ui.spinner(label + ' ' + i + ' of ' + list.length));
          try { if (await step(d)) okN++; } catch (e) { console.error(e); }
        }
        if (!alive) return;
        allBusy = false; queueStatus.textContent = '';
        const failed = list.length - okN, text = summary(okN, failed);
        if (failed && drafts.length) queueStatus.appendChild(h('p', { class: 'add-msg-err' }, text)); else if (text) W.ui.toast(text);
        layout();
      }
      function fillAll() {
        return runAll('Reading photo', (d) => !!d.file, fillOne, (ok, failed) => failed
          ? plural(failed) + ' could not be filled from the photo. See the note on each one.' : 'Details filled for ' + plural(ok) + '. Check them, then save.');
      }
      function saveAll() {
        return runAll('Saving', () => true, (d) => saveOne(d, false), (ok, failed) => failed
          ? (ok ? 'Saved ' + plural(ok) + '. ' : '') + plural(failed) + ' still need' + (failed === 1 ? 's' : '') + ' attention. See the note on each one.' : 'Saved ' + plural(ok));
      }

      layout();
      return () => { urls.forEach((u) => URL.revokeObjectURL(u));
        alive = false;
        root.removeEventListener('dragover', onOver); root.removeEventListener('dragleave', onLeave); root.removeEventListener('drop', onDrop);
        drafts.forEach((d) => { d.gone = true; if (d.url) URL.revokeObjectURL(d.url); if (d.photoRef && !d.busy) W.img.remove(d.photoRef).catch(() => {}); });
        drafts.length = 0;
      };
    }
  };
})();
