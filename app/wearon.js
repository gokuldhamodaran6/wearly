/* Wearly: "wear it on my photo". Cuts each garment photo out of its background and places it on the person's own photo,
   sized and positioned from body pose points (shoulders, hips, ankles). Runs on the device. It is a placed overlay, not a re-drawn photo. */
(function () {
  'use strict';
  const W = window.W; const cuts = new Map();
  const loadImg = (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image')); im.src = url; });

  /* Garment cut-out: if the photo's border is one plain colour, flood-fill that background away from the edges. Returns {canvas, cut:boolean}. */
  async function cutout(url, pureWhite) {
    if (cuts.has(url)) return cuts.get(url);
    const p = (async () => {
      const im = await loadImg(url); const k = Math.min(1, 640 / Math.max(im.naturalWidth, im.naturalHeight)); const w = Math.max(8, Math.round(im.naturalWidth * k)), h = Math.max(8, Math.round(im.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
      let d; try { d = x.getImageData(0, 0, w, h); } catch (e) { return { canvas: c, cut: false }; } const px = d.data;
      const border = []; for (let i = 0; i < w; i += 2) { border.push(i, (h - 1) * w + i); } for (let j = 0; j < h; j += 2) { border.push(j * w, j * w + w - 1); }
      let r = 0, g = 0, b = 0; border.forEach((i) => { r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; }); r /= border.length; g /= border.length; b /= border.length;
      const dist = (i) => Math.abs(px[i * 4] - r) + Math.abs(px[i * 4 + 1] - g) + Math.abs(px[i * 4 + 2] - b);
      const plain = border.filter((i) => dist(i) < 60).length / border.length;
      if (pureWhite) {                                               /* a cut-out the app made itself: its background is pure white, inside holes too */
        let x0 = w, y0 = h, x1 = 0, y1 = 0, kept = 0; for (let i = 0; i < w * h; i++) { if (px[i * 4] >= 247 && px[i * 4 + 1] >= 247 && px[i * 4 + 2] >= 247) px[i * 4 + 3] = 0; else { kept++; const xx = i % w, yy = (i - xx) / w; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; } }
        /* trim the pale fringe that image compression leaves along the outline */
        for (let pass = 0; pass < 3; pass++) { const kill = []; for (let i = 0; i < w * h; i++) { if (!px[i * 4 + 3]) continue; const xx = i % w; const edge = (xx > 0 && !px[(i - 1) * 4 + 3]) || (xx < w - 1 && !px[(i + 1) * 4 + 3]) || (i >= w && !px[(i - w) * 4 + 3]) || (i < w * h - w && !px[(i + w) * 4 + 3]);
            if (edge && (pass === 0 || Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) >= 170)) kill.push(i); } kill.forEach((i) => { px[i * 4 + 3] = 0; }); }
        if (kept > w * h * 0.02) { x.putImageData(d, 0, 0); const t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1; t.getContext('2d').drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height); return { canvas: t, cut: true }; }
      }
      if (plain < 0.82) return { canvas: c, cut: false };            /* busy background: leave the photo as it is */
      const TOL = 74, seen = new Uint8Array(w * h), stack = [];
      border.forEach((i) => { if (!seen[i] && dist(i) < TOL) { seen[i] = 1; stack.push(i); } });
      while (stack.length) { const i = stack.pop(); const xx = i % w, yy = (i - xx) / w;
        if (xx > 0) { const n = i - 1; if (!seen[n] && dist(n) < TOL) { seen[n] = 1; stack.push(n); } } if (xx < w - 1) { const n = i + 1; if (!seen[n] && dist(n) < TOL) { seen[n] = 1; stack.push(n); } }
        if (yy > 0) { const n = i - w; if (!seen[n] && dist(n) < TOL) { seen[n] = 1; stack.push(n); } } if (yy < h - 1) { const n = i + w; if (!seen[n] && dist(n) < TOL) { seen[n] = 1; stack.push(n); } } }
      let x0 = w, y0 = h, x1 = 0, y1 = 0, kept = 0;
      for (let i = 0; i < w * h; i++) { if (seen[i]) px[i * 4 + 3] = 0; else { kept++; const xx = i % w, yy = (i - xx) / w; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; } }
      if (kept < w * h * 0.03 || kept > w * h * 0.97) return { canvas: c, cut: false };
      /* soften the edge: fade pixels that touch the removed background */
      for (let i = 0; i < w * h; i++) { if (seen[i]) continue; const xx = i % w, yy = (i - xx) / w; let n = 0; if (xx > 0 && seen[i - 1]) n++; if (xx < w - 1 && seen[i + 1]) n++; if (yy > 0 && seen[i - w]) n++; if (yy < h - 1 && seen[i + w]) n++; if (n) px[i * 4 + 3] = n > 1 ? 90 : 170; }
      x.putImageData(d, 0, 0);
      const t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1; t.getContext('2d').drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height);
      return { canvas: t, cut: true };
    })().catch(() => null);
    cuts.set(url, p); return p;
  }

  const LONG_BOTTOM = ['Pants', 'Trousers', 'Jeans', 'Nightwear'], LONG_TOP = ['Dresses', 'Traditional'], LONG_LAYER = ['Coats'];
  /* where a garment goes, in photo pixels: {cx, top, w, h, rot} */
  function place(item, g, P) {
    const slot = W.slotOf(item.category), ar = g.height / g.width; let w, h, top, cx, rot = 0;
    if (slot === 'top' || slot === 'layer') {
      const layer = slot === 'layer'; w = P.shW * (layer ? 2.0 : 1.8); h = w * ar;
      const maxH = P.torso * (LONG_TOP.includes(item.category) ? 2.7 : LONG_LAYER.includes(item.category) ? 2.5 : layer ? 1.75 : 1.5);
      if (h > maxH) { h = maxH; w = Math.max(P.shW * 1.35, h / ar); }
      top = P.sh.y - P.torso * (layer ? 0.2 : 0.16); cx = P.sh.x; rot = P.shRot;
    } else if (slot === 'bottom') {
      top = P.hip.y - P.torso * 0.2; cx = P.hip.x; rot = P.hipRot * 0.5;
      if (LONG_BOTTOM.includes(item.category)) { h = (P.ankleY - top) * 1.03; w = Math.min(P.hipW * 2.5, Math.max(P.hipW * 1.55, h / ar)); }
      else { w = P.hipW * 1.95; h = Math.min(w * ar, (P.ankleY - top) * 0.62); }
    } else if (slot === 'shoes') { w = Math.max(P.hipW * 1.5, P.stance + P.hipW * 0.9); h = w * ar; cx = P.ankleX; top = P.ankleY - h * 0.42; }
    else if (item.category === 'Hats and caps' && P.eyeY != null) { w = P.shW * 0.78; h = w * ar; cx = P.headX; top = P.eyeY - h * 0.92; }
    else if (item.category === 'Bags' && P.wrist) { w = P.shW * 0.95; h = w * ar; cx = P.wrist.x; top = P.wrist.y - h * 0.12; }
    else return null;
    return { cx, top, w, h, rot };
  }
  function points(kp, W0, H0) {
    const pt = (n) => (kp[n] && kp[n].s > 0.3) ? { x: kp[n].x * W0, y: kp[n].y * H0 } : null;
    const ls = pt('leftShoulder'), rs = pt('rightShoulder'), lh = pt('leftHip'), rh = pt('rightHip'); if (!ls || !rs || !lh || !rh) return null;
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); const sh = mid(ls, rs), hip = mid(lh, rh); const torso = Math.max(20, hip.y - sh.y);
    const la = pt('leftAnkle'), ra = pt('rightAnkle'); const le = pt('leftEye'), re = pt('rightEye'); const lw = pt('leftWrist'), rw = pt('rightWrist');
    const ang = (a, b) => { const A = a.x < b.x ? a : b, B = a.x < b.x ? b : a; return Math.atan2(B.y - A.y, B.x - A.x); };
    return { sh, hip, torso, shW: Math.max(20, Math.abs(ls.x - rs.x)), hipW: Math.max(16, Math.abs(lh.x - rh.x), Math.abs(ls.x - rs.x) * 0.62), shRot: ang(ls, rs), hipRot: ang(lh, rh),
      ankleY: la && ra ? (la.y + ra.y) / 2 : Math.min(H0 * 0.97, hip.y + torso * 1.55), ankleX: la && ra ? (la.x + ra.x) / 2 : hip.x, stance: la && ra ? Math.abs(la.x - ra.x) : 0,
      eyeY: le && re ? (le.y + re.y) / 2 : null, headX: le && re ? (le.x + re.x) / 2 : sh.x, wrist: (lw && rw) ? (lw.y > rw.y ? lw : rw) : (lw || rw) };
  }
  const ORDER = { bottom: 1, shoes: 2, top: 3, layer: 4, accessory: 5, socks: 0 };

  /* draw(canvas, photoUrl, pose, items, adjust) -> {worn:[ids], skipped:[{id, why}]}. adjust: {itemId: {s, dx, dy}} (scale, shift as a share of shoulder width). */
  async function draw(canvas, photoUrl, pose, items, adjust) {
    const im = await loadImg(photoUrl); const k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)); canvas.width = Math.round(im.naturalWidth * k); canvas.height = Math.round(im.naturalHeight * k);
    const x = canvas.getContext('2d'); x.drawImage(im, 0, 0, canvas.width, canvas.height);
    const P = pose && pose.kp ? points(pose.kp, canvas.width, canvas.height) : null; const out = { worn: [], skipped: [] }; if (!P) return out;
    const list = items.slice().sort((a, b) => (ORDER[W.slotOf(a.category)] || 0) - (ORDER[W.slotOf(b.category)] || 0));
    for (const it of list) {
      const url = W.img.url(it.photo); if (!url) { out.skipped.push({ id: it.id, why: 'no photo' }); continue; }
      const g = await cutout(url, !!it.cutout); if (!g) { out.skipped.push({ id: it.id, why: 'photo could not be read' }); continue; }
      const pl = place(it, g.canvas, P); if (!pl) { out.skipped.push({ id: it.id, why: 'not shown on the photo' }); continue; }
      const a = (adjust && adjust[it.id]) || {}; const s = a.s || 1; const w = pl.w * s, h = pl.h * s; const cx = pl.cx + (a.dx || 0) * P.shW, top = pl.top + (a.dy || 0) * P.shW - (h - pl.h) * 0.15;
      x.save(); x.translate(cx, top); x.rotate(pl.rot); x.shadowColor = 'rgba(0,0,0,0.28)'; x.shadowBlur = Math.max(6, P.shW * 0.06); x.shadowOffsetY = Math.max(2, P.shW * 0.02);
      x.drawImage(g.canvas, -w / 2, 0, w, h); x.restore(); out.worn.push(it.id); if (!g.cut) out.skipped.push({ id: it.id, why: 'busy background, shown as a rectangle' });
    }
    return out;
  }
  W.wearOn = { draw, cutout };
})();
