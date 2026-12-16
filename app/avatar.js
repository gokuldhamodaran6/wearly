/* Wearly avatar. W.avatar.mount(el, {profile, items, height, onAngle, focus}) -> { setItems, setProfile, setAngle, setFocus, spin, dispose }.
   A parametric body built from the profile measurements, dressed by slot. three.js r128 when WebGL works, SVG otherwise.
   When profile.face holds a likeness (docs/avatar-likeness-spec.md) the head is fitted to its landmarks and textured with its picture. */
(function () {
  'use strict';
  const W = window.W = window.W || {};
  const TAU = Math.PI * 2, HEX = /^#[0-9a-fA-F]{6}$/;
  const FACE_DATA_URL = new URL('vendor/face-data.js', (document.currentScript && document.currentScript.src) || location.href).href;
  const hex = (c, d) => HEX.test(c || '') ? c : d;
  const num = (v, lo, hi, d) => { const n = Number(v); return v !== null && v !== '' && isFinite(n) && n >= lo && n <= hi ? n : d; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const cssVar = (name, d) => { try { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return HEX.test(v) ? v : d; } catch (e) { return d; } };
  const shade = (c, f) => '#' + [1, 3, 5].map((i) => { const v = parseInt(c.substr(i, 2), 16); return Math.round(Math.max(0, Math.min(255, f < 0 ? v * (1 + f) : v + (255 - v) * f))).toString(16).padStart(2, '0'); }).join('');
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  /* smooth curve through keyframes [key, v1, v2, ...] (ascending key); returns f(key) -> [key, v1, v2, ...] */
  function sampler(keys) {
    const n = keys.length;
    return (y) => {
      if (y <= keys[0][0]) return [y].concat(keys[0].slice(1));
      if (y >= keys[n - 1][0]) return [y].concat(keys[n - 1].slice(1));
      let i = 0; while (keys[i + 1][0] < y) i++;
      const a = keys[Math.max(i - 1, 0)], b = keys[i], c = keys[i + 1], d = keys[Math.min(i + 2, n - 1)], t = (y - b[0]) / (c[0] - b[0]);
      return b.map((_, j) => j ? cr(a[j], b[j], c[j], d[j], t) : y);
    };
  }

  /* ---------- body model (metres, feet on y = 0, front is +z) ---------- */
  function dims(p) {
    p = p || {}; const m = p.measurements || {};
    const hCm = num(p.heightCm, 120, 230, 170), h = hCm / 100, k = hCm / 170;
    const b = p.build === 'slim' ? 0.92 : p.build === 'broad' ? 1.1 : 1;
    const chest = num(m.chest, 55, 190, 94 * k * b), waist = num(m.waist, 45, 190, 80 * k * b * (b > 1 ? 1.04 : 1));
    const hips = num(m.hips, 55, 190, 97 * k * b), sh = num(m.shoulders, 28, 70, 42 * k * (0.4 + 0.6 * b));
    const axes = (c, ratio) => { const a = c / 100 / (TAU * Math.sqrt((1 + ratio * ratio) / 2)); return [a, a * ratio]; };
    const ch = axes(chest, 0.7), wa = axes(waist, 0.74), hi = axes(hips, 0.72);
    const lf = Math.min(1.35, Math.max(0.8, Math.sqrt((chest + hips) / (191 * k)))), lr = k * lf;   /* limb thickness */
    const crotch = Math.min(0.5 * h, Math.max(0.42 * h, num(m.inseam, 45, 115, hCm * 0.46) / 100));
    const shH = Math.max(sh / 200, ch[0] * 0.98), neckR = 0.054 * k * Math.sqrt(lf);
    const D = { h, k, lr, crotch, shH, neckR, hipA: hi[0], hipB: hi[1], chB: ch[1], hipY: crotch + 0.06 * h, waistY: 0.615 * h, shY: 0.797 * h,
      La: 0.33 * h, armRot: 0.15, jx: shH - 0.03 * k, skin: hex(p.skinTone, '#C99A7A') };
    D.T = sampler([   /* torso and neck: [y, half width, half depth, depth offset] */
      [crotch - 0.012 * h, 0.02 * k, 0.02 * k, 0], [crotch + 0.004 * h, hi[0] * 0.62, hi[1] * 0.74, -0.004 * k], [crotch + 0.03 * h, hi[0] * 0.95, hi[1] * 0.97, -0.01 * k],
      [D.hipY, hi[0], hi[1], -0.012 * k], [D.waistY, wa[0], wa[1], 0], [0.675 * h, lerp(wa[0], ch[0], 0.65), lerp(wa[1], ch[1], 0.65), 0.006 * k],
      [0.725 * h, ch[0], ch[1], 0.01 * k], [0.775 * h, lerp(ch[0], shH, 0.6), ch[1] * 0.93, 0.006 * k], [0.808 * h, shH * 0.93, ch[1] * 0.74, 0],
      [0.832 * h, shH * 0.52, ch[1] * 0.56, -0.004 * k], [0.85 * h, neckR * 1.3, neckR * 1.2, -0.004 * k], [0.865 * h, neckR, neckR, 0], [0.9 * h, neckR * 0.97, neckR * 0.97, 0]]);
    const thigh = hi[0] * 0.5, lk = [[0.045, 0.034], [0.07, 0.035], [0.13, 0.039], [0.27, 0.05], [0.43, 0.058], [0.6, 0.052], [0.72, 0.064], [0.87, 0.08]];
    D.Lg = sampler(lk.map((q) => [q[0] * crotch, Math.min(q[1] * lr, thigh), lerp(0.085 * k, thigh, q[0])])   /* leg: [y, radius, centre x] */
      .concat([[crotch, thigh, thigh], [crotch * 1.1, thigh * 0.98, thigh], [crotch * 1.17, thigh * 0.7, thigh]]));
    D.A = sampler([[-0.055, 0.01], [-0.035, 0.03], [0, 0.047], [0.12, 0.049], [0.3, 0.044], [0.48, 0.037], [0.6, 0.04], [0.8, 0.032], [1, 0.026]].map((q) => [q[0], q[1] * lr]));
    return D;
  }
  /* rings are [y, rx, rz, cx, cz] */
  function shellRings(D, y0, y1, off, flare, n) {   /* torso-following shell; below the hips it hangs with an optional flare */
    return span(y0, y1, n || 12).map((y) => {
      if (y >= D.hipY || flare === null) { const t = D.T(y); return [y, t[1] + off, t[2] + off, 0, t[3]]; }
      const t = D.T(D.hipY), f = (D.hipY - y) * (flare || 0.03); return [y, t[1] + off + f, t[2] + off + f * 0.85, 0, t[3]];
    });
  }
  const legRings = (D, s, y0, y1, off, n) => span(y0, y1, n || 10).map((y) => { const l = D.Lg(y); return [y, l[1] + off, l[1] + off, s * l[2], 0]; });
  const armRings = (D, d0, d1, off, n) => span(d0, d1, n || 10).map((d) => { const r = D.A(d)[1] + off; return [-d * D.La, r, r, 0, 0]; });
  const shawlRings = (D) => { const h = D.h, k = D.k; return [[0.69 * h, D.shH + 0.075 * k, D.chB + 0.05 * k, 0, 0], [0.75 * h, D.shH + 0.072 * k, D.chB + 0.05 * k, 0, 0], [0.8 * h, D.shH + 0.04 * k, D.chB + 0.03 * k, 0, 0], [0.835 * h, D.shH * 0.62, D.chB * 0.8, 0, 0], [0.858 * h, D.neckR * 1.6, D.neckR * 1.6, 0, 0]]; };

  /* ---------- what is worn ---------- */
  const ACC = { 'Hats and caps': 'hat', 'Belts': 'belt', 'Ties': 'tie', 'Bags': 'bag', 'Watches and jewellery': 'watch' };
  const slotOf = (c) => W.slotOf ? W.slotOf(c) : 'accessory';
  function outfit(items) {
    const o = { acc: {}, names: [] }, base = cssVar('--tile', '#ECEEF5');
    (items || []).filter(Boolean).forEach((it) => {
      const s = slotOf(it.category), g = { cat: it.category, color: hex(it.colorHex, '#9AA0B5') };
      if (s === 'accessory') { if (ACC[it.category]) o.acc[ACC[it.category]] = g; } else o[s] = g;   /* last one wins */
      o.names.push(String(it.name || it.category || 'Item'));
    });
    const tc = o.top && o.top.cat, bc = o.bottom && o.bottom.cat, lc = o.layer && o.layer.cat;
    o.topG = o.top ? { color: o.top.color, sleeve: ['T-shirts', 'Gym wear', 'Innerwear'].includes(tc) ? 0.3 : 0.97, hem: tc === 'Dresses' ? 'dress' : tc === 'Traditional' ? 'long' : 'hip' }
      : { color: shade(base, 0.35), sleeve: 0, hem: 'hip', base: true };
    const suit = !o.bottom && lc === 'Suit sets';   /* a suit set brings its own trousers */
    o.botG = suit ? { color: o.layer.color, kind: 'full' } : o.bottom ? { color: o.bottom.color, kind: bc === 'Skirts' ? 'skirt' : bc === 'Shorts' ? 'short' : bc === 'Swimwear' ? 'brief' : 'full' } : { color: shade(base, -0.1), kind: 'short', base: true };
    o.layG = o.layer ? { color: o.layer.color, kind: lc === 'Shawls and scarves' ? 'shawl' : lc === 'Coats' ? 'coat' : 'jacket' } : null;
    o.label = o.names.length ? 'Your avatar wearing ' + o.names.join(', ') : 'Your avatar in a plain vest and shorts';
    return o;
  }
  /* garment heights shared by the 3D and SVG figures */
  function cuts(D, o) {
    const c = D.crotch, h = D.h;
    return { topHem: o.topG.hem === 'dress' ? c * 0.6 : o.topG.hem === 'long' ? c * 0.72 : c + 0.035 * h, topFlare: o.topG.hem === 'dress' ? 0.22 : 0.05, topY: 0.84 * h,
      legEnd: o.botG.kind === 'short' ? c * 0.7 : o.botG.kind === 'brief' ? c * 0.86 : c * 0.085, skirtHem: c * 0.62,
      layHem: o.layG && o.layG.kind === 'coat' ? c * 0.68 : c - 0.01 * h };
  }

  /* ---------- likeness (profile.face): validation, data file, head fit, texture ---------- */
  const FACE_N = 468, FACE_UNIT = 10000, HAIR = '#2A211D';
  /* stored data is untrusted: returns {lm, url, hair, sampled} or null */
  function faceOf(p) {
    const f = p && p.face; if (!f || typeof f !== 'object' || !Array.isArray(f.lm) || f.lm.length !== FACE_N * 3) return null;
    for (let i = 0; i < f.lm.length; i++) if (typeof f.lm[i] !== 'number' || !isFinite(f.lm[i]) || Math.abs(f.lm[i]) > 4 * FACE_UNIT) return null;
    const live = typeof f.textureUrl === 'string' && /^(blob:|data:image\/)/.test(f.textureUrl) ? f.textureUrl : '';
    const url = live || (typeof f.texture === 'string' && W.img && W.img.url ? W.img.url(f.texture) : '');
    return url ? { lm: f.lm, url, hair: hex(f.hair, HAIR), sampled: hex(f.skinSampled, '') } : null;
  }
  let faceData = null;
  function loadFaceData() {   /* the canonical face mesh (28 KB), fetched only when a profile has a face */
    if (window.W_FACE_DATA) return Promise.resolve();
    if (!faceData) faceData = new Promise((res, rej) => {
      const sc = document.createElement('script'); sc.src = FACE_DATA_URL;
      sc.onload = () => (window.W_FACE_DATA ? res() : rej(new Error('face data empty'))); sc.onerror = () => { faceData = null; sc.remove(); rej(new Error('face data missing')); };
      document.head.appendChild(sc);
    });
    return faceData;
  }
  const facePt = (lm, i) => [lm[i * 3] / FACE_UNIT, lm[i * 3 + 1] / FACE_UNIT];   /* landmark i in texture units (0..1, y down) */
  function rimBox(lm) { const R = window.W_FACE_DATA.rim.map((i) => facePt(lm, i)), xs = R.map((q) => q[0]), ys = R.map((q) => q[1]);
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)]; }

  /* Per-vertex facts about the canonical mesh, worked out once: ring = triangle steps from the outline (0, 1, 2+),
     mirror = the vertex at the same place on the other side of the face. */
  let topo = null;
  function faceTopo() {
    if (topo) return topo;
    const F = window.W_FACE_DATA, ring = new Array(FACE_N).fill(2), mirror = [];
    F.rim.forEach((v) => { ring[v] = 0; });
    for (let a = 0; a < F.t.length; a += 3) { const tr = [F.t[a], F.t[a + 1], F.t[a + 2]]; if (tr.some((v) => ring[v] === 0)) tr.forEach((v) => { if (ring[v]) ring[v] = 1; }); }
    for (let i = 0; i < FACE_N; i++) { let best = i, bd = Infinity; for (let j = 0; j < FACE_N; j++) { const d = Math.hypot(F.v[j * 3] + F.v[i * 3], F.v[j * 3 + 1] - F.v[i * 3 + 1], F.v[j * 3 + 2] - F.v[i * 3 + 2]); if (d < bd) { bd = d; best = j; } } mirror.push(best); }
    return (topo = { ring, mirror });
  }

  /* Landmarks -> head in avatar space. Returns flat arrays: the 468 mask vertices, then 9 shell rings; plus the hair cap. */
  function fitHead(lm, D) {
    const F = window.W_FACE_DATA, h = D.h, k = D.k, N = FACE_N;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const P = (i) => [lm[i * 3], -lm[i * 3 + 1], -lm[i * 3 + 2]], C = []; for (let i = 0; i < N; i++) C.push([F.v[i * 3], F.v[i * 3 + 1], F.v[i * 3 + 2]]);
    /* head frame from five left-right pairs, so roll, yaw and pitch of the photo drop out */
    let ex = [0, 0, 0]; [[33, 263], [133, 362], [61, 291], [234, 454], [58, 288]].forEach((q) => { const d = nrm(sub(P(q[1]), P(q[0]))); ex = [ex[0] + d[0], ex[1] + d[1], ex[2] + d[2]]; }); ex = nrm(ex);
    const ez = nrm(cross(ex, sub(P(10), P(152)))), ey = cross(ez, ex);
    /* scale to canonical centimetres, eye mid point on the canonical one */
    const pairs = [[33, 263], [234, 454], [10, 152], [61, 291], [168, 152]]; let sc = 0; pairs.forEach((q) => { sc += dist(C[q[0]], C[q[1]]) / (dist(P(q[0]), P(q[1])) || 1) / pairs.length; });
    const U = []; for (let i = 0; i < N; i++) { const q = P(i); U.push([dot(q, ex) * sc, dot(q, ey) * sc, dot(q, ez) * sc]); }
    const mid = (A) => [(A[33][0] + A[263][0]) / 2, (A[33][1] + A[263][1]) / 2, (A[33][2] + A[263][2]) / 2], um = mid(U), cm = mid(C);
    /* depth is the network's weak point: match nose-to-cheek depth to the average face, then keep 60 % of the person's own */
    const dU = U[1][2] - (U[234][2] + U[454][2]) / 2, dC = C[1][2] - (C[234][2] + C[454][2]) / 2, gz = Math.max(0.7, Math.min(1.8, dC / (dU || 1e-6)));
    /* towards the outline the depth falls back to the average face, and the outline is made left-right symmetric: this keeps the join to the shell free of creases */
    const T = faceTopo(), LZ = [0, 0.3, 0.6], V = [];
    for (let i = 0; i < N; i++) V.push([U[i][0] - um[0] + cm[0], U[i][1] - um[1] + cm[1], C[i][2] + LZ[T.ring[i]] * ((U[i][2] - um[2]) * gz + cm[2] - C[i][2])]);
    const Vs = V.map((q, i) => { const m = V[T.mirror[i]], f = T.ring[i] === 0 ? 0.5 : T.ring[i] === 1 ? 0.25 : 0; return [q[0] + f * (-m[0] - q[0]), q[1] + f * (m[1] - q[1]), q[2] + f * (m[2] - q[2])]; });
    const w = (q) => [q[0] * 0.01 * k, 0.942 * h + (q[1] - 2.664) * 0.01 * k, (q[2] + 2.436) * 0.01 * k + 0.012 * k], pos = [], uv = [];
    for (let i = 0; i < N; i++) { const q = w(Vs[i]); pos.push(q[0], q[1], q[2]); uv.push(lm[i * 3] / FACE_UNIT, 1 - lm[i * 3 + 1] / FACE_UNIT); }
    if (pos.some((v) => !isFinite(v))) throw new Error('face fit failed');
    const idx = F.t.slice(), rim = F.rim, n = rim.length, R = rim.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    /* shell: each rim vertex runs to an equator loop through the ears (Bezier), then round the back (quarter ellipsoid) */
    const yc = 0.935 * h, ze = -0.01 * k, zb = -0.103 * k, yp = yc + 0.004 * h, rxE = Math.max(0.079 * k, 1.02 * Math.max.apply(null, R.map((q) => Math.abs(q[0]))));
    const yTop = Math.max(h, Math.max.apply(null, R.map((q) => q[1])) + 0.02 * h), yLow = Math.min(0.882 * h, Math.min.apply(null, R.map((q) => q[1])) + 0.011 * h);
    const E = R.map((q) => { const a = Math.atan2(q[1] - yc, q[0]); return [rxE * Math.cos(a), yc + (Math.sin(a) >= 0 ? yTop - yc : yc - yLow) * Math.sin(a), ze]; });
    const onRim = {}, nb = {}; rim.forEach((v) => { onRim[v] = 1; });
    for (let a = 0; a < F.t.length; a += 3) { const tr = [F.t[a], F.t[a + 1], F.t[a + 2]]; tr.forEach((v) => { if (onRim[v]) tr.forEach((u) => { if (!onRim[u]) (nb[v] = nb[v] || {})[u] = 1; }); }); }
    const B = R.map((r, i) => { const ks = Object.keys(nb[rim[i]] || {}), m = [0, 0, 0]; ks.forEach((u) => { for (let a = 0; a < 3; a++) m[a] += pos[u * 3 + a] / ks.length; });
      const L = dist(r, E[i]), d = ks.length ? nrm(sub(r, m)) : [0, 0, -1]; return [r, [r[0] + d[0] * L / 3, r[1] + d[1] * L / 3, r[2] + d[2] * L / 3], [E[i][0], E[i][1], ze + L / 3], E[i]]; });
    const surf = (i, t) => {
      if (t <= 1) { const b = B[i], u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1, 2].map((a) => c[0] * b[0][a] + c[1] * b[1][a] + c[2] * b[2][a] + c[3] * b[3][a]); }
      const c = Math.cos((t - 1) * Math.PI / 2), s2 = Math.sin((t - 1) * Math.PI / 2); return [E[i][0] * c, yp + (E[i][1] - yp) * c, ze + (zb - ze) * s2];
    };
    const quads = (prev, cur, out) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; out.push(prev[i], cur[j], prev[j], prev[i], cur[i], cur[j]); } };
    /* shell vertices take a texel just outside their own outline point, which is flat skin tone in the baked texture.
       (One shared corner texel would smear a slice of the photo across the first row of shell triangles.) */
    let prev = rim.slice(), base = N, ucx = 0, ucy = 0; rim.forEach((v) => { ucx += uv[v * 2] / n; ucy += uv[v * 2 + 1] / n; });
    const edge = (v) => Math.max(0.004, Math.min(0.996, v)), suv = rim.map((v) => [edge(ucx + (uv[v * 2] - ucx) * 1.15), edge(ucy + (uv[v * 2 + 1] - ucy) * 1.15)]);
    [0.25, 0.5, 0.75, 1, 1.2, 1.4, 1.6, 1.8, 2].forEach((t) => { const cur = []; for (let i = 0; i < n; i++) { const q = surf(i, t); pos.push(q[0], q[1], q[2]); uv.push(suv[i][0], suv[i][1]); cur.push(base++); } quads(prev, cur, idx); prev = cur; });
    /* hair cap: the same surface pushed out a little, starting at a hairline that depends on how high the rim vertex sits */
    const hp = [], hi = [], start = R.map((q) => q[1] >= 0.947 * h ? 0.3 : q[1] >= 0.925 * h ? 1 : Math.min(1.75, 1 + 0.75 * (0.925 * h - q[1]) / (0.055 * h))); let hprev = null, hb = 0;
    [0, 0.25, 0.5, 0.75, 1, 1.2, 1.4, 1.6, 1.8, 2].forEach((t) => { const cur = []; for (let i = 0; i < n; i++) { const q = surf(i, Math.max(t, start[i])); hp.push(q[0] * 1.065, yc + (q[1] - yc) * 1.065 + 0.002 * h, ze + (q[2] - ze) * 1.065); cur.push(hb++); }
      if (hprev) quads(hprev, cur, hi); hprev = cur; });
    return { pos, uv, idx, hairPos: hp, hairIdx: hi, rxE };
  }

  /* Face picture -> texture canvas: skin tone everywhere, the photo only inside a feathered face outline, so the seam is flat skin. */
  function bakeFace(img, face, skinHex) {
    const S = 512, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
    const out = mk(), g = out.getContext('2d'), m = mk(), mg = m.getContext('2d'), ph = mk(), pg = ph.getContext('2d', { willReadFrequently: true });
    const R = window.W_FACE_DATA.rim.map((i) => facePt(face.lm, i)); let cx = 0, cy = 0; R.forEach((q) => { cx += q[0] / R.length; cy += q[1] / R.length; });
    mg.fillStyle = '#fff'; mg.beginPath(); R.forEach((q, j) => { const x = (cx + (q[0] - cx) * 0.9) * S, y = (cy + (q[1] - cy) * 0.9) * S; if (j) mg.lineTo(x, y); else mg.moveTo(x, y); }); mg.closePath(); mg.fill();
    const sm = document.createElement('canvas'); sm.width = sm.height = Math.round(S / 12); sm.getContext('2d').drawImage(m, 0, 0, sm.width, sm.height);   /* blur by scaling down and up: works without ctx.filter */
    mg.clearRect(0, 0, S, S); mg.imageSmoothingEnabled = true; mg.imageSmoothingQuality = 'high'; mg.drawImage(sm, 0, 0, S, S);
    pg.drawImage(img, 0, 0, S, S);
    if (face.sampled && face.sampled.toLowerCase() !== skinHex.toLowerCase()) {   /* the user picked another skin tone: the face follows it */
      const ch = (c, i) => Math.max(1, parseInt(c.substr(1 + i * 2, 2), 16)), gain = [0, 1, 2].map((i) => Math.max(0.5, Math.min(2, ch(skinHex, i) / ch(face.sampled, i))));
      const im = pg.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) { d[i] *= gain[0]; d[i + 1] *= gain[1]; d[i + 2] *= gain[2]; } pg.putImageData(im, 0, 0);
    }
    pg.globalCompositeOperation = 'destination-in'; pg.drawImage(m, 0, 0);
    g.fillStyle = skinHex; g.fillRect(0, 0, S, S); g.drawImage(ph, 0, 0); return out;
  }

  /* ---------- three.js figure ---------- */
  function loft(T3, rings, o) {
    o = o || {}; const seg = o.seg || 32, sub = o.sub || 3, gap = o.gap || 0, sq = o.sq || 1, n = rings.length, pts = [];
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < sub; s++) { const a = rings[Math.max(i - 1, 0)], b = rings[i], c = rings[i + 1], d = rings[Math.min(i + 2, n - 1)]; pts.push(b.map((_, j) => cr(a[j], b[j], c[j], d[j], s / sub))); }
    pts.push(rings[n - 1]);
    const cols = gap ? seg + 1 : seg, pos = [], idx = [], up = pts[pts.length - 1][0] > pts[0][0], pw = (v) => Math.sign(v) * Math.pow(Math.abs(v), sq);
    pts.forEach((r) => { for (let j = 0; j < cols; j++) { const t = gap ? gap / 2 + (TAU - gap) * j / seg : TAU * j / seg; pos.push(r[3] + Math.max(r[1], 1e-4) * pw(Math.sin(t)), r[0], r[4] + Math.max(r[2], 1e-4) * pw(Math.cos(t))); } });
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * cols + j, b = i * cols + (j + 1) % cols, c = a + cols, d = b + cols; if (up) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d); }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  function mount3d(el, st) {
    const T3 = window.THREE; if (!T3 || !T3.WebGLRenderer) throw new Error('three.js missing');
    const renderer = new T3.WebGLRenderer({ antialias: true, alpha: true });   /* throws when WebGL is unavailable */
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setClearColor(0x000000, 0); renderer.outputEncoding = T3.sRGBEncoding;
    const cv = renderer.domElement; cv.style.cssText = 'display:block;width:100%;height:100%'; cv.setAttribute('aria-hidden', 'true'); el.appendChild(cv);
    const scene = new T3.Scene(), camera = new T3.PerspectiveCamera(28, 1, 0.1, 30), rig = new T3.Group(); scene.add(rig);
    scene.add(new T3.HemisphereLight(0xffffff, 0xaeb3c8, 0.85));
    [[0xffffff, 0.7, 1.6, 3, 3.2], [0xdde4ff, 0.22, -2.4, 1.2, 2], [0xffffff, 0.55, -1.6, 2.6, -3]].forEach((l) => { const d = new T3.DirectionalLight(l[0], l[1]); d.position.set(l[2], l[3], l[4]); scene.add(d); });
    /* soft round contact shadow */
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const cx = sc.getContext('2d');
    if (cx) { const gr = cx.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(18,19,28,0.32)'); gr.addColorStop(0.6, 'rgba(18,19,28,0.1)'); gr.addColorStop(1, 'rgba(18,19,28,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128); }
    const shTex = new T3.CanvasTexture(sc), shGeo = new T3.CircleGeometry(1, 40), shMat = new T3.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false });
    const shadow = new T3.Mesh(shGeo, shMat); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; scene.add(shadow);
    let res = [], D = null, size = [0, 0], faceTex = null, faceKey = '';

    const dropFaceTex = () => { if (faceTex) faceTex.dispose(); faceTex = null; faceKey = ''; };
    function faceTexture(face, skin) {   /* one baked texture per (picture, skin tone); changing outfits does not bake again */
      const key = face.url + '|' + skin + '|' + face.sampled;
      if (faceTex && faceKey === key) return faceTex;
      dropFaceTex(); faceTex = new T3.CanvasTexture(bakeFace(face.img, face, skin)); faceTex.encoding = T3.sRGBEncoding; faceTex.anisotropy = 4; faceKey = key; return faceTex;
    }
    /* fitted head for the likeness, or null to keep the plain head */
    function photoHead(put, mat) {
      const face = st.face; if (!face || !window.W_FACE_DATA) { dropFaceTex(); return null; }
      let fit, tex; try { fit = fitHead(face.lm, D); tex = faceTexture(face, D.skin); } catch (e) { console.error(e); dropFaceTex(); return null; }
      const geo = (pos, idx, uv) => { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
      /* the photo already carries its own light, so the material is part lit, part self-lit */
      const hm = new T3.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35, color: new T3.Color(0.65, 0.65, 0.65), roughness: 0.7, metalness: 0 }); res.push(hm);
      put(rig, geo(fit.pos, fit.idx, fit.uv), hm); put(rig, geo(fit.hairPos, fit.hairIdx), mat(face.hair, 0.92, true));
      return { rxE: fit.rxE, mat: hm };
    }

    /* the plain head: ellipsoid, nose, eyes, brows, mouth and a hair cap set back to leave the forehead clear */
    function plainHead(put, mat, skin) {
      const h = D.h, k = D.k, ball = () => new T3.SphereGeometry(1, 28, 18);
      const hk = [[0.868, 0.012, 0.012, 0.02], [0.874, 0.03, 0.036, 0.018], [0.89, 0.051, 0.068, 0.009], [0.915, 0.068, 0.088, 0.003], [0.94, 0.077, 0.097, 0], [0.965, 0.074, 0.094, -0.002], [0.985, 0.056, 0.072, -0.004], [0.997, 0.025, 0.032, -0.004], [1, 0.001, 0.001, -0.004]];
      put(rig, loft(T3, hk.map((q) => [q[0] * h, q[1] * k, q[2] * k, 0, q[3] * k])), skin);
      put(rig, ball(), skin, [0, 0.922 * h, 0.098 * k], [0.011 * k, 0.019 * k, 0.013 * k]);                                   /* nose */
      const dark = mat(shade(D.skin, -0.72), 0.5), hair = mat(HAIR, 0.92, true);
      [-1, 1].forEach((s) => {
        put(rig, ball(), dark, [s * 0.03 * k, 0.942 * h, 0.088 * k], [0.008 * k, 0.0042 * k, 0.004 * k]);                        /* eye */
        put(rig, ball(), hair, [s * 0.03 * k, 0.953 * h, 0.09 * k], [0.013 * k, 0.0026 * k, 0.004 * k]);                          /* brow */
      });
      put(rig, ball(), mat(shade(D.skin, -0.3), 0.6), [0, 0.897 * h, 0.079 * k], [0.019 * k, 0.0035 * k, 0.005 * k]);            /* mouth */
      put(rig, loft(T3, [[0.912, 0.058, 0.078], [0.926, 0.075, 0.093], [0.94, 0.077, 0.097], [0.965, 0.074, 0.094], [0.985, 0.056, 0.072], [0.997, 0.025, 0.032], [1, 0.001, 0.001]].map((q, i) => [(q[0] + 0.001 * i) * h, (q[1] + 0.007) * k, (q[2] + 0.007) * k, 0, (i === 1 ? -0.015 : -0.013) * k])), hair);
    }
    function clear() { res.forEach((r) => r.dispose()); res = []; while (rig.children.length) rig.remove(rig.children[0]); }
    function build() {
      clear(); D = dims(st.profile); const o = st.outfit, C = cuts(D, o), h = D.h, k = D.k, mats = {};
      const mat = (c, rough, dbl) => { const key = c + rough + (dbl ? 'd' : ''); if (!mats[key]) { const m = new T3.MeshStandardMaterial({ color: new T3.Color(c).convertSRGBToLinear(), roughness: rough, metalness: 0, side: dbl ? T3.DoubleSide : T3.FrontSide }); mats[key] = m; res.push(m); } return mats[key]; };
      const put = (parent, geo, m, p, s, r) => { res.push(geo); const me = new T3.Mesh(geo, m); if (p) me.position.set(p[0], p[1], p[2]); if (s) me.scale.set(s[0], s[1], s[2]); if (r) me.rotation.set(r[0], r[1], r[2]); parent.add(me); return me; };
      const ball = () => new T3.SphereGeometry(1, 28, 18), tube = (open) => new T3.CylinderGeometry(1, 1, 1, 28, 1, !!open);
      const skin = mat(D.skin, 0.62), cloth = (c) => mat(c, 0.86, true), TS = { sq: 0.88, seg: 40 };
      /* body */
      put(rig, loft(T3, shellRings(D, D.crotch - 0.012 * h, 0.9 * h, 0, null, 26), TS), skin);
      const head = photoHead(put, mat); st.faceShown = !!head;
      const earGeo = () => { const g = ball(); if (head) { const u = g.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, 0.004, 0.996); } return g; };   /* ears take the flat skin texel of the face texture */
      [-1, 1].forEach((s) => put(rig, earGeo(), head ? head.mat : skin, [s * (head ? head.rxE - 0.002 * k : 0.077 * k), 0.928 * h, -0.004 * k], [0.008 * k, 0.022 * k, 0.014 * k]));
      if (!head) plainHead(put, mat, skin);
      const shoes = o.shoes, socks = o.socks, foot = shoes ? cloth(shoes.color) : socks ? cloth(socks.color) : skin, legTop = D.crotch * 1.17, arms = {};
      [-1, 1].forEach((s) => {
        const fx = s * D.Lg(0)[2];
        put(rig, loft(T3, legRings(D, s, 0.045 * D.crotch, legTop, 0, 16), { seg: 24 }), skin);
        if (shoes) {
          put(rig, ball(), foot, [fx, 0.046 * k, 0.058 * k], [0.05 * k, 0.04 * k, 0.137 * k]);
          put(rig, tube(), mat(shade(shoes.color, shoes.color.toLowerCase() === '#ffffff' ? -0.25 : -0.45), 0.9), [fx, 0.011 * k, 0.058 * k], [0.051 * k, 0.022 * k, 0.139 * k]);
          put(rig, loft(T3, legRings(D, s, 0.03 * h, 0.066 * h, 0.009 * k, 3), { seg: 24 }), foot);
        } else put(rig, ball(), foot, [fx, 0.038 * k, 0.052 * k], [(socks ? 0.047 : 0.044) * k, 0.037 * k, (socks ? 0.124 : 0.12) * k]);
        if (socks) put(rig, loft(T3, legRings(D, s, 0.03 * h, 0.145 * h, 0.005 * k, 5), { seg: 24 }), cloth(socks.color));
        if (o.botG.kind !== 'skirt') put(rig, loft(T3, legRings(D, s, C.legEnd, legTop, (o.botG.kind === 'full' ? 0.013 : 0.011) * k, 14), { seg: 24 }), cloth(o.botG.color));
        const arm = arms[s] = new T3.Group(); arm.position.set(s * D.jx, D.shY, 0); arm.rotation.z = s * D.armRot; rig.add(arm);
        put(arm, loft(T3, armRings(D, -0.055, 1, 0, 16), { seg: 20 }), skin);
        put(arm, ball(), skin, [0, -(D.La + 0.046 * h), 0.004 * k], [0.017 * D.lr, 0.05 * h, 0.038 * D.lr]);                      /* hand */
        put(arm, ball(), skin, [-s * 0.004 * k, -(D.La + 0.03 * h), 0.036 * D.lr], [0.011 * D.lr, 0.028 * h, 0.012 * D.lr], [0.35, 0, 0]);   /* thumb */
        if (o.topG.sleeve) put(arm, loft(T3, armRings(D, -0.055, o.topG.sleeve, 0.011 * k, 12), { seg: 20 }), cloth(o.topG.color));
        if (o.layG && o.layG.kind !== 'shawl') put(arm, loft(T3, armRings(D, -0.06, 0.985, 0.022 * k, 12), { seg: 20 }), cloth(o.layG.color));
      });
      /* bottom, top, layer */
      if (o.botG.kind === 'skirt') put(rig, loft(T3, shellRings(D, C.skirtHem, D.waistY + 0.01 * h, 0.012 * k, 0.3, 10), TS), cloth(o.botG.color));
      else put(rig, loft(T3, shellRings(D, D.crotch - 0.012 * h, D.waistY + 0.008 * h, 0.011 * k, null, 10), TS), cloth(o.botG.color));
      put(rig, loft(T3, shellRings(D, C.topHem, C.topY, 0.015 * k, C.topFlare, 14), TS), cloth(o.topG.color));
      if (o.layG && o.layG.kind === 'shawl') put(rig, loft(T3, shawlRings(D), { gap: 0.3, seg: 40, sub: 4 }), cloth(o.layG.color));
      else if (o.layG) put(rig, loft(T3, shellRings(D, C.layHem, 0.846 * h, 0.028 * k, 0.07, 14), { gap: 0.5, sq: 0.88, seg: 40 }), cloth(o.layG.color));
      /* accessories */
      const a = o.acc, wY = D.T(D.waistY), front = (y) => { const t = D.T(y); return t[2] + t[3]; };
      if (a.hat) {
        const hm = cloth(a.hat.color);
        const hs = head ? 1.09 : 1;   /* the fitted head carries a thicker hair cap */
        put(rig, new T3.SphereGeometry(1, 32, 14, 0, TAU, 0, Math.PI / 2), hm, [0, 0.957 * h, -0.004 * k], [0.086 * k * hs, 0.05 * h, 0.106 * k * hs], [-0.08, 0, 0]);
        put(rig, tube(), hm, [0, 0.96 * h, 0.105 * k], [0.068 * k, 0.006 * k, 0.07 * k], [0.12, 0, 0]);
      }
      if (a.belt) {
        put(rig, loft(T3, shellRings(D, D.waistY - 0.012 * h, D.waistY + 0.01 * h, 0.019 * k, null, 2), TS), cloth(a.belt.color));
        put(rig, new T3.BoxGeometry(0.036 * k, 0.03 * k, 0.008 * k), mat('#C9CCD6', 0.35), [0, D.waistY - 0.001 * h, wY[2] + wY[3] + 0.019 * k]);
      }
      if (a.tie) {   /* a strip that follows the chest */
        const y1 = 0.84 * h, y0 = D.waistY + 0.012 * h, pos = [], idx = [], n = 12;
        span(0, 1, n).forEach((t, i) => { const y = lerp(y1, y0, t), w = (t < 0.08 ? 0.02 : t > 0.9 ? lerp(0.036, 0.002, (t - 0.9) / 0.1) : lerp(0.013, 0.036, (t - 0.08) / 0.82)) * k, z = front(y) + 0.019 * k; pos.push(-w, y, z, w, y, z); if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); });
        const tg = new T3.BufferGeometry(); tg.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); tg.setIndex(idx); tg.computeVertexNormals(); put(rig, tg, cloth(a.tie.color));
      }
      if (a.bag) {
        const bg = new T3.Group(), bm = cloth(a.bag.color); bg.position.set(0, -(D.La + 0.06 * h), 0); bg.rotation.z = D.armRot; arms[-1].add(bg);
        put(bg, new T3.TorusGeometry(0.06 * k, 0.006 * k, 8, 28), bm, [0, -0.045 * k, 0], null, [0, Math.PI / 2, 0]);
        put(bg, new T3.BoxGeometry(0.085 * k, 0.2 * k, 0.28 * k), bm, [0, -0.19 * k, 0]);
      }
      if (a.watch) {
        const wr = D.A(0.93)[1];
        put(arms[1], tube(true), cloth(a.watch.color), [0, -0.93 * D.La, 0], [wr + 0.004 * k, 0.02 * k, wr + 0.004 * k]);
        put(arms[1], tube(), mat('#E6E8EF', 0.3), [wr + 0.005 * k, -0.93 * D.La, 0], [0.016 * k, 0.006 * k, 0.016 * k], [0, 0, Math.PI / 2]);
      }
      shadow.scale.set(0.42 * k, 0.42 * k, 1); frame();
    }
    function frame() {
      if (!D) return; const asp = size[1] ? size[0] / size[1] : 1, t = Math.tan(camera.fov * Math.PI / 360);
      camera.aspect = asp;
      if (st.focus === 'head') { const dist = Math.max(0.47 * D.h, 0.26 * D.k / 2 / (t * asp)); camera.position.set(0, D.h * 0.935, dist); camera.lookAt(0, D.h * 0.93, 0); shadow.visible = false; }
      else { const dist = Math.max(D.h * 1.13 / 2 / t, 0.98 * D.k / 2 / (t * asp)); camera.position.set(0, D.h * 0.56, dist); camera.lookAt(0, D.h * 0.5, 0); shadow.visible = true; }
      camera.updateProjectionMatrix();
    }
    const lost = (e) => e.preventDefault(), back = () => st.invalidate();
    cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', back);
    return {
      target: cv, build, focus: frame,
      resize(w, h) { size = [w, h]; renderer.setSize(w, h, false); frame(); },
      draw() { rig.rotation.y = st.angle * Math.PI / 180; renderer.render(scene, camera); },
      dispose() {
        cv.removeEventListener('webglcontextlost', lost); cv.removeEventListener('webglcontextrestored', back);
        clear(); dropFaceTex(); shGeo.dispose(); shMat.dispose(); shTex.dispose(); renderer.dispose();
        try { renderer.forceContextLoss(); } catch (e) { /* already gone */ }
        if (cv.parentNode) cv.parentNode.removeChild(cv);
      }
    };
  }

  /* ---------- SVG fallback (no reference to three.js below this line) ---------- */
  function mountSvg(el, st) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach((a) => n.setAttribute(a, attrs[a])); if (parent) parent.appendChild(n); return n; };
    const svg = s('svg', { viewBox: '0 0 200 440', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet' }); svg.style.cssText = 'display:block;width:100%;height:100%';
    el.appendChild(svg); s('ellipse', { cx: 100, cy: 426, rx: 52, ry: 7, fill: 'rgba(18,19,28,0.12)' }, svg);
    const g = s('g', {}, svg), clipId = 'avface' + Math.random().toString(36).slice(2, 9); let wasBack = null;
    function build() {
      while (g.firstChild) g.removeChild(g.firstChild);
      const D = dims(st.profile), o = st.outfit, C = cuts(D, o), h = D.h, k = D.k, u = 400 / h, back = isBack(), line = 'rgba(18,19,28,0.28)';
      const X = (x) => (100 + x * u).toFixed(1), Y = (y) => (425 - y * u).toFixed(1);
      const shape = (c, d) => s('path', { d, fill: c, stroke: line, 'stroke-width': 0.8, 'stroke-linejoin': 'round' }, g);
      /* outline of a ring list; inner > 0 keeps only the part outside a centre gap, on one side */
      const poly = (c, rings, side, inner) => {
        const R = rings.map((r) => [side ? side * Math.max(inner, 0) : r[3] - r[1], side ? side * (r[1] + (r[3] || 0)) : r[3] + r[1], r[0]]);
        shape(c, 'M' + R.map((r) => X(r[1]) + ' ' + Y(r[2])).join('L') + 'L' + R.slice().reverse().map((r) => X(r[0]) + ' ' + Y(r[2])).join('L') + 'Z');
      };
      const armPt = (sd, d) => [sd * (D.jx + Math.sin(D.armRot) * d * D.La), D.shY - Math.cos(D.armRot) * d * D.La];
      const armPoly = (c, sd, d0, d1, off) => {   /* tapered arm or sleeve */
        const P = span(d0, d1, 8).map((d) => { const m = armPt(sd, d), r = D.A(d)[1] + off; return [m[0] - Math.cos(D.armRot) * r, m[1] - sd * Math.sin(D.armRot) * r, m[0] + Math.cos(D.armRot) * r, m[1] + sd * Math.sin(D.armRot) * r]; });
        shape(c, 'M' + P.map((q) => X(q[0]) + ' ' + Y(q[1])).join('L') + 'L' + P.slice().reverse().map((q) => X(q[2]) + ' ' + Y(q[3])).join('L') + 'Z');
      };
      const limb = (c, sd, d0, d1, wide, cap) => { const a = armPt(sd, d0), b = armPt(sd, d1); s('line', { x1: X(a[0]), y1: Y(a[1]), x2: X(b[0]), y2: Y(b[1]), stroke: c, 'stroke-width': (wide * u).toFixed(1), 'stroke-linecap': cap || 'round' }, g); };
      const oval = (c, x, y, rx, ry) => s('ellipse', { cx: X(x), cy: Y(y), rx: (rx * u).toFixed(1), ry: (ry * u).toFixed(1), fill: c, stroke: line, 'stroke-width': 0.8 }, g);
      const sk = D.skin, lw = 0.09 * D.lr, footC = o.shoes ? o.shoes.color : o.socks ? o.socks.color : sk;
      [-1, 1].forEach((sd) => {
        poly(sk, legRings(D, sd, 0.03 * h, D.crotch * 1.1, 0, 14));
        if (o.socks) poly(o.socks.color, legRings(D, sd, 0.03 * h, 0.145 * h, 0.005 * k, 4));
        oval(footC, sd * D.Lg(0)[2] * 1.05, 0.026 * k, (o.shoes ? 0.056 : 0.046) * k, (o.shoes ? 0.03 : 0.024) * k);
      });
      poly(sk, shellRings(D, D.crotch - 0.01 * h, 0.9 * h, 0, null, 26));
      if (o.botG.kind === 'skirt') poly(o.botG.color, shellRings(D, C.skirtHem, D.waistY + 0.01 * h, 0.012 * k, 0.3, 8));
      else { [-1, 1].forEach((sd) => poly(o.botG.color, legRings(D, sd, C.legEnd, D.crotch * 1.08, 0.012 * k, 12))); poly(o.botG.color, shellRings(D, D.crotch - 0.004 * h, D.waistY + 0.008 * h, 0.011 * k, null, 8)); }
      poly(o.topG.color, shellRings(D, C.topHem, C.topY, 0.015 * k, C.topFlare, 14));
      const a = o.acc, jacket = o.layG && o.layG.kind !== 'shawl';
      if (a.belt) { poly(a.belt.color, shellRings(D, D.waistY - 0.012 * h, D.waistY + 0.01 * h, 0.017 * k, null, 2)); if (!back) s('rect', { x: X(-0.018 * k), y: Y(D.waistY + 0.012 * h), width: (0.036 * k * u).toFixed(1), height: (0.026 * h * u).toFixed(1), fill: '#C9CCD6', stroke: line, 'stroke-width': 0.6 }, g); }
      if (a.tie && !back) { const t1 = 0.835 * h, t0 = D.waistY + 0.012 * h, w = 0.034 * k; shape(a.tie.color, 'M' + [[-0.016 * k, t1], [0.016 * k, t1], [0.01 * k, t1 - 0.02 * h], [w, t0 + 0.03 * h], [0, t0], [-w, t0 + 0.03 * h], [-0.01 * k, t1 - 0.02 * h]].map((p) => X(p[0]) + ' ' + Y(p[1])).join('L') + 'Z'); }
      if (jacket) { const jr = shellRings(D, C.layHem, 0.846 * h, 0.028 * k, 0.07, 14); if (back) poly(o.layG.color, jr); else [-1, 1].forEach((sd) => poly(o.layG.color, jr, sd, 0.038 * k)); }
      [-1, 1].forEach((sd) => {
        armPoly(sk, sd, -0.04, 1, 0); const hp = armPt(sd, 1.13); oval(sk, hp[0], hp[1], 0.021 * D.lr, 0.05 * h);
        if (o.topG.sleeve) armPoly(o.topG.color, sd, -0.04, o.topG.sleeve, 0.011 * k);
        if (jacket) armPoly(o.layG.color, sd, -0.045, 0.985, 0.022 * k);
      });
      if (o.layG && !jacket) poly(o.layG.color, shawlRings(D));
      const bagSide = back ? 1 : -1;   /* the bag hand and the watch wrist swap sides when seen from behind */
      if (a.watch) limb(a.watch.color, -bagSide, 0.9, 0.96, lw * 0.78, 'butt');
      if (a.bag) { const p = armPt(bagSide, 1.2); s('path', { d: 'M' + X(p[0] - 0.04 * k) + ' ' + Y(p[1] - 0.08 * k) + 'Q' + X(p[0]) + ' ' + Y(p[1] + 0.06 * k) + ' ' + X(p[0] + 0.04 * k) + ' ' + Y(p[1] - 0.08 * k), fill: 'none', stroke: a.bag.color, 'stroke-width': 2.2 }, g); s('rect', { x: X(p[0] - 0.075 * k), y: Y(p[1] - 0.08 * k), width: (0.15 * k * u).toFixed(1), height: (0.2 * k * u).toFixed(1), rx: 3, fill: a.bag.color, stroke: line, 'stroke-width': 0.8 }, g); }
      /* head, hair, face, hat */
      const face = st.face && window.W_FACE_DATA ? st.face : null; st.faceShown = !!face;
      const hy = 0.935 * h, hrx = 0.077 * k, hry = 0.066 * h, hairC = face ? face.hair : HAIR;
      [-1, 1].forEach((sd) => oval(sk, sd * hrx, 0.928 * h, 0.01 * k, 0.022 * k)); oval(sk, 0, hy, hrx, hry);
      if (back) oval(hairC, 0, hy + 0.006 * h, hrx * 1.05, hry * 0.98);
      else {
        s('path', { d: 'M' + X(-hrx * 1.04) + ' ' + Y(hy + 0.004 * h) + 'A' + (hrx * 1.04 * u).toFixed(1) + ' ' + (hry * 1.04 * u).toFixed(1) + ' 0 0 1 ' + X(hrx * 1.04) + ' ' + Y(hy + 0.004 * h) + 'Q' + X(0) + ' ' + Y(hy + hry * 1.15) + ' ' + X(-hrx * 1.04) + ' ' + Y(hy + 0.004 * h) + 'Z', fill: hairC }, g);
        if (face) {   /* the face picture, clipped to the head oval, its outline stretched from chin to forehead */
          const b = rimBox(face.lm), fw = 2 * hrx * u / (b[2] - b[0]), fh = 0.107 * h * u / (b[3] - b[1]), ix = 100 - hrx * u - b[0] * fw, iy = 425 - 0.978 * h * u - b[1] * fh;
          const mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2, pts = window.W_FACE_DATA.rim.map((i) => { const q = facePt(face.lm, i); return (ix + (mx + (q[0] - mx) * 0.96) * fw).toFixed(1) + ',' + (iy + (my + (q[1] - my) * 0.96) * fh).toFixed(1); });
          s('ellipse', { cx: X(0), cy: Y(hy), rx: (hrx * u).toFixed(1), ry: (hry * u).toFixed(1) }, s('clipPath', { id: clipId }, g));
          s('polygon', { points: pts.join(' ') }, s('clipPath', { id: clipId + 'f' }, g));   /* the stored picture is grey outside the face outline */
          s('image', { href: face.url, x: ix.toFixed(1), y: iy.toFixed(1), width: fw.toFixed(1), height: fh.toFixed(1), preserveAspectRatio: 'none', 'clip-path': 'url(#' + clipId + 'f)' }, s('g', { 'clip-path': 'url(#' + clipId + ')' }, g));
        } else {
          [-1, 1].forEach((sd) => s('ellipse', { cx: X(sd * 0.03 * k), cy: Y(0.94 * h), rx: 1.8, ry: 1.1, fill: shade(sk, -0.72) }, g));
          s('path', { d: 'M' + X(-0.017 * k) + ' ' + Y(0.897 * h) + 'L' + X(0.017 * k) + ' ' + Y(0.897 * h), stroke: shade(sk, -0.35), 'stroke-width': 1.2, 'stroke-linecap': 'round' }, g);
        }
      }
      if (a.hat) {
        const by = 0.962 * h, hw = hrx * 1.1;
        shape(a.hat.color, 'M' + X(-hw) + ' ' + Y(by) + 'A' + (hw * u).toFixed(1) + ' ' + (0.052 * h * u).toFixed(1) + ' 0 0 1 ' + X(hw) + ' ' + Y(by) + 'Z');
        if (!back) oval(a.hat.color, 0, by - 0.002 * h, hw * 0.92, 0.008 * h);
      }
      wasBack = back;
    }
    const isBack = () => st.angle >= 110 && st.angle <= 250;
    return {
      target: svg, build, resize() {},
      focus() { svg.setAttribute('viewBox', st.focus === 'head' ? '52 4 96 96' : '0 0 200 440'); },
      draw() { if (isBack() !== wasBack) build(); const sx = Math.max(0.36, Math.abs(Math.cos(st.angle * Math.PI / 180))); g.setAttribute('transform', 'translate(100 0) scale(' + sx.toFixed(3) + ' 1) translate(-100 0)'); },
      dispose() { if (svg.parentNode) svg.parentNode.removeChild(svg); }
    };
  }

  /* ---------- public API ---------- */
  W.avatar = {
    mount(el, opts) {
      opts = opts || {};
      const st = { profile: opts.profile || {}, outfit: outfit(opts.items), angle: 0, invalidate: () => {}, face: null, faceShown: false, focus: opts.focus === 'head' ? 'head' : 'body' };
      const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      let raf = 0, last = 0, spinning = false, dead = false, drag = null, drv = null, ro = null;
      el.style.position = 'relative'; el.style.width = '100%'; el.style.height = num(opts.height, 80, 4000, 420) + 'px';
      const HINT = '. Drag, or press the left and right arrow keys, to turn it.';
      const onAngle = typeof opts.onAngle === 'function' ? opts.onAngle : null;
      const tell = () => { if (onAngle) { try { onAngle(Math.round(st.angle)); } catch (e) { /* caller problem */ } } };
      const label = () => el.setAttribute('aria-label', st.outfit.label + (st.faceShown ? ', with your face' : '') + HINT);
      el.setAttribute('role', 'img'); label(); el.setAttribute('tabindex', '0'); el.setAttribute('data-avatar-face', 'none');
      try { drv = mount3d(el, st); el.setAttribute('data-avatar', '3d'); }
      catch (e) { Array.from(el.querySelectorAll('canvas')).forEach((c) => el.removeChild(c)); drv = mountSvg(el, st); el.setAttribute('data-avatar', '2d'); }
      const tick = (t) => {
        raf = 0; if (dead) return;
        if (spinning && !drag) { st.angle = (st.angle + Math.min(t - (last || t), 100) * 0.018) % 360; }
        last = t; drv.draw();
        if (spinning) raf = requestAnimationFrame(tick);
      };
      const invalidate = st.invalidate = () => { if (!raf && !dead) raf = requestAnimationFrame(tick); };
      const fit = () => { const w = el.clientWidth, h = el.clientHeight; if (w > 0 && h > 0) { drv.resize(w, h); invalidate(); } };
      /* drag to turn; vertical swipes still scroll the page */
      const tg = drv.target; tg.style.touchAction = 'pan-y'; tg.style.cursor = 'grab';
      const down = (e) => { if (e.button) return; drag = { id: e.pointerId, x: e.clientX }; tg.style.cursor = 'grabbing'; try { tg.setPointerCapture(e.pointerId); } catch (x) { /* older browsers */ } };
      const move = (e) => { if (!drag || e.pointerId !== drag.id) return; st.angle = (((st.angle + (e.clientX - drag.x) * 0.6) % 360) + 360) % 360; drag.x = e.clientX; invalidate(); tell(); };
      const up = (e) => { if (!drag || e.pointerId !== drag.id) return; drag = null; last = 0; tg.style.cursor = 'grab'; };
      /* keyboard: left and right arrows turn 15 degrees, Home faces front */
      const key = (e) => { const d = e.key === 'ArrowLeft' ? -15 : e.key === 'ArrowRight' ? 15 : e.key === 'Home' ? -st.angle : 0; if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault(); spinning = false; st.angle = (((st.angle + d) % 360) + 360) % 360; invalidate(); tell(); };
      el.addEventListener('keydown', key);
      tg.addEventListener('pointerdown', down); tg.addEventListener('pointermove', move); tg.addEventListener('pointerup', up); tg.addEventListener('pointercancel', up);
      if (window.ResizeObserver) { ro = new ResizeObserver(fit); ro.observe(el); } else window.addEventListener('resize', fit);
      const rebuild = () => { if (dead) return; drv.build(); label(); if (faceImg) faceState(st.faceShown ? 'photo' : 'error'); invalidate(); };
      /* likeness: load the face picture and the face mesh data, then swap the plain head for the fitted one.
         data-avatar-face on the container is 'none' | 'loading' | 'photo' | 'error'. */
      let faceUrl = null, faceImg = null;
      const faceState = (v) => el.setAttribute('data-avatar-face', v);
      function syncFace() {
        const f = faceOf(st.profile), url = f ? f.url : null;
        if (url === faceUrl) { st.face = f && faceImg ? Object.assign(f, { img: faceImg }) : null; return; }
        faceUrl = url; faceImg = null; st.face = null;
        if (!f) { faceState('none'); return; }
        faceState('loading');
        const img = new Image();
        const shown = new Promise((res, rej) => { img.onload = () => (img.naturalWidth ? res() : rej(new Error('empty picture'))); img.onerror = () => rej(new Error('face picture did not load')); });
        img.src = url;
        Promise.all([loadFaceData(), shown]).then(() => {
          if (dead || faceUrl !== url) return;
          faceImg = img; const now = faceOf(st.profile); st.face = now ? Object.assign(now, { img }) : null; rebuild();
        }, () => { if (!dead && faceUrl === url) faceState('error'); });
      }
      syncFace(); drv.build(); drv.focus(); label(); fit(); invalidate();
      return {
        setItems(items) { st.outfit = outfit(items); rebuild(); },
        setProfile(profile) { st.profile = profile || {}; syncFace(); rebuild(); },
        /* 'head' frames the head and shoulders (for checking a likeness), 'body' the whole figure */
        setFocus(mode) { st.focus = mode === 'head' ? 'head' : 'body'; if (!dead) { drv.focus(); invalidate(); } },
        setAngle(deg) { st.angle = ((num(deg, -1e6, 1e6, 0) % 360) + 360) % 360; invalidate(); },
        spin(on) { spinning = !!on && !calm; last = 0; if (spinning) invalidate(); },
        dispose() {
          if (dead) return; dead = true; spinning = false; if (raf) cancelAnimationFrame(raf);
          tg.removeEventListener('pointerdown', down); tg.removeEventListener('pointermove', move); tg.removeEventListener('pointerup', up); tg.removeEventListener('pointercancel', up);
          el.removeEventListener('keydown', key); el.removeAttribute('tabindex');
          if (ro) ro.disconnect(); else window.removeEventListener('resize', fit);
          faceUrl = null; faceImg = null; st.face = null; drv.dispose();
        }
      };
    }
  };
})();
