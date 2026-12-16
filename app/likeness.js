/* Wearly likeness: on-device photo analysis for the avatar. Loaded lazily by views/tryon.js when a scan starts.
   W.likeness = { load(onStep), face(file, onStep), body(file, heightCm, onStep), release() }. See docs/avatar-likeness-spec.md.
   Nothing here stores anything or talks to another host: models come from vendor/ next to this file. */
(function () {
  'use strict';
  const W = window.W = window.W || {};
  const HERE = (document.currentScript && document.currentScript.src) || location.href;
  const at = (rel) => new URL(rel, HERE).href;
  const TEX = 512, UNIT = 10000, N = 468;
  const PAIRS = [[33, 263], [133, 362], [61, 291], [234, 454], [58, 288]];
  const SKIN_PTS = [205, 425, 50, 280, 187, 411, 151];
  const RANGE = { chest: [60, 160], waist: [45, 160], hips: [60, 170], shoulders: [28, 65], inseam: [50, 110] };
  const PLUS_MINUS = { shoulders: 3, chest: 10, waist: 8, hips: 8, inseam: 4 };
  const MSG = {
    'unreadable': 'We could not open that file as a photo. Use a JPG or PNG from your camera or gallery.',
    'load-failed': 'The photo tools could not start on this device. Check your connection and try again, or keep the plain avatar.',
    'busy': 'A photo is already being analysed. Wait for it to finish.',
    'no-face': 'We could not find a face in that photo. Use a clear, front-facing photo.',
    'many-faces': 'Use a photo with only you in it.',
    'turned': 'Face the camera straight on, then try another photo.',
    'too-small': 'Your face is too small in that photo to build from. Use a closer photo, such as a selfie at arm\'s length.',
    'dark': 'The photo is too dark or too bright on your face. Try again in even daylight.',
    'no-body': 'We could not find your whole body in that photo. Stand back so you are in frame from head to feet.',
    'height': 'Enter your height first. It is the scale for every other measurement.'
  };
  const LOW = 'This face is small in the photo, so it will look soft. A close-up selfie gives a sharper result.';
  const fail = (code, message) => ({ ok: false, code, message: message || MSG[code] });
  let H = null, backend = 'webgl', busy = false, step = () => {};

  /* ---------- loading ---------- */
  function inject(src) {
    return new Promise((res, rej) => {
      const had = Array.from(document.scripts).find((s) => s.src === src);
      if (had && had.dataset.ready) return res();
      const s = had || document.createElement('script');
      s.addEventListener('load', () => { s.dataset.ready = '1'; res(); }); s.addEventListener('error', () => { s.remove(); rej(new Error('script ' + src)); });
      if (!had) { s.src = src; document.head.appendChild(s); }
    });
  }
  /* Model weights ship as base64 text files (the host serves no raw binary). Requests for them are answered with the decoded bytes. */
  let shimmed = false;
  function weightsShim() {
    if (shimmed) return; shimmed = true; const real = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (!/\.weights\.txt(\?|$)/.test(url)) return real(input, init);
      const r = await real(input, init); if (!r.ok) return r;
      const b64 = (await r.text()).replace(/\s+/g, ''); const bin = atob(b64); const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return new Response(out.buffer, { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
    };
  }
  async function make(kind) {
    const off = { enabled: false };
    const cfg = { backend, modelBasePath: at('vendor/human/models/'), cacheModels: false, debug: false, async: false, cacheSensitivity: 0, warmup: 'none',
      filter: off, hand: off, object: off, gesture: off, face: off, body: off, segmentation: off };
    if (kind === 'face') cfg.face = { enabled: true, detector: { modelPath: 'blazeface.json', rotation: false, maxDetected: 2, minConfidence: 0.2 }, mesh: { enabled: true, modelPath: 'facemesh.json' },
      iris: off, attention: off, emotion: off, description: off, antispoof: off, liveness: off };
    if (kind === 'body') cfg.body = { enabled: true, modelPath: 'blazepose-full.json', maxDetected: 1, minConfidence: 0.1 };
    if (kind === 'seg') cfg.segmentation = { enabled: true, modelPath: 'selfie.json' };
    weightsShim();
    const h = new window.Human.Human(cfg); await h.load(); return h;
  }
  async function start() {
    if (H) return;
    await inject(at('vendor/human/human.js')); await inject(at('vendor/face-data.js'));
    if (!window.Human || !window.Human.Human || !window.W_FACE_DATA) throw new Error('tools missing');
    H = {};
  }
  const tool = async (kind) => H[kind] || (H[kind] = await make(kind));
  /* run fn; if the graphics backend fails, rebuild everything once on the plain JavaScript backend */
  async function guarded(fn) {
    try { await start(); return await fn(); }
    catch (e) {
      if (backend !== 'webgl') throw e;
      console.warn('likeness: retrying without WebGL', e); backend = 'cpu'; H = H ? {} : null;
      await start(); return fn();
    }
  }

  /* ---------- images ---------- */
  function decode(file) {
    return new Promise((res, rej) => {
      let url; try { url = URL.createObjectURL(file); } catch (e) { return rej(e); }
      const im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); if (!im.naturalWidth || !im.naturalHeight) return rej(new Error('empty')); res(crop(im, 0, 0, im.naturalWidth, im.naturalHeight, im.naturalWidth, im.naturalHeight)); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); }; im.src = url;
    });
  }
  /* draw a source rectangle (it may reach outside the image) into a new canvas, on mid grey */
  function crop(src, x, y, w, h, outW, outH) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(outW)); c.height = Math.max(1, Math.round(outH));
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
    g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height); return c;
  }
  const fit = (src, max) => { const k = Math.min(1, max / Math.max(src.width, src.height)); return crop(src, 0, 0, src.width, src.height, src.width * k, src.height * k); };
  const square = (src, q) => crop(src, q.x, q.y, q.side, q.side, TEX, TEX);
  const hexOf = (rgb) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

  /* ---------- pose ---------- */
  async function poseOf(canvas) {
    const r = await (await tool('body')).detect(canvas); const b = r && r.body && r.body[0]; if (!b) return null;
    const kp = {}; (b.keypoints || []).forEach((k) => { if (k && k.part && k.position) kp[k.part] = { x: k.position[0], y: k.position[1], s: k.score || 0 }; });
    return kp;
  }
  const seen = (kp, names, min) => names.every((n) => kp && kp[n] && kp[n].s > (min || 0.5));

  /* ---------- face ---------- */
  async function facesIn(canvas) {
    const r = await (await tool('face')).detect(canvas);
    return ((r && r.face) || []).filter((f) => f && Array.isArray(f.mesh) && f.mesh.length >= N);
  }
  const strong = (f) => (f.boxScore || 0) >= 0.6 && (f.faceScore || 0) >= 0.8;
  const boxArea = (f) => (f.box ? f.box[2] * f.box[3] : 0);
  /* where to look for the head, in source pixels: pose-guided first, then the whole frame, then the top of a tall photo */
  function headCrops(src, pose, scale) {
    const out = [], w = src.width, h = src.height, sq = Math.min(w, h);
    if (seen(pose, ['leftShoulder', 'rightShoulder'])) {
      const pts = ['nose', 'leftEye', 'rightEye', 'leftEar', 'rightEar'].map((n) => pose[n]).filter((p) => p && p.s > 0.5);
      if (pts.length) {
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length / scale, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length / scale;
        const side = Math.min(sq, Math.max(48, 1.25 * Math.hypot(pose.leftShoulder.x - pose.rightShoulder.x, pose.leftShoulder.y - pose.rightShoulder.y) / scale));
        out.push({ x: Math.max(0, Math.min(w - side, cx - side / 2)), y: Math.max(0, Math.min(h - side, cy - side / 2)), side });
      }
    }
    out.push({ x: (w - sq) / 2, y: (h - sq) / 2, side: sq });
    if (h > w * 1.2) [0, 0.5, 1].forEach((t) => out.push({ x: 0, y: Math.min(h - w, t * Math.max(0, 0.6 * h - w)), side: w }));   /* down the top 60 % */
    return out;
  }
  /* head frame from the landmarks: yaw, pitch and roll in degrees (spec 3.4) */
  function headPose(m) {
    const P = (i) => [m[i][0], -m[i][1], -m[i][2]], nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    let ex = [0, 0, 0]; PAIRS.forEach((p) => { const a = P(p[0]), b = P(p[1]), d = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); ex = [ex[0] + d[0], ex[1] + d[1], ex[2] + d[2]]; }); ex = nrm(ex);
    const t = P(10), c = P(152), ey = [t[0] - c[0], t[1] - c[1], t[2] - c[2]];
    const ez = nrm([ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]]), deg = 180 / Math.PI;
    return { yaw: Math.atan2(ez[0], ez[2]) * deg, pitch: Math.asin(Math.max(-1, Math.min(1, -ez[1]))) * deg, roll: Math.atan2(ex[1], ex[0]) * deg };
  }
  /* trimmed mean of the cheek and forehead patches (spec 3.9); also returns their mean brightness */
  function sampleSkin(canvas, m, eyeSpan) {
    const g = canvas.getContext('2d'), r = Math.max(2, Math.round(eyeSpan * 0.06)), px = [];
    SKIN_PTS.forEach((i) => { const d = g.getImageData(Math.round(m[i][0]) - r, Math.round(m[i][1]) - r, 2 * r + 1, 2 * r + 1).data;
      for (let j = 0; j < d.length; j += 4) px.push([0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2], d[j], d[j + 1], d[j + 2]]); });
    px.sort((a, b) => a[0] - b[0]);
    const a = Math.floor(px.length * 0.25), b = Math.ceil(px.length * 0.9), s = [0, 0, 0]; let luma = 0;
    for (let i = a; i < b; i++) { s[0] += px[i][1]; s[1] += px[i][2]; s[2] += px[i][3]; luma += px[i][0]; }
    return { hex: hexOf(s.map((v) => v / (b - a))), luma: luma / (b - a) };
  }
  /* a strip above the forehead, along the chin-to-forehead direction */
  function sampleHair(canvas, m) {
    const g = canvas.getContext('2d'), fh = Math.hypot(m[10][0] - m[152][0], m[10][1] - m[152][1]) || 1, ux = (m[10][0] - m[152][0]) / fh, uy = (m[10][1] - m[152][1]) / fh, px = [];
    for (let t = 0.16; t <= 0.26; t += 0.02) for (let s = -0.12; s <= 0.12; s += 0.02) {
      const x = Math.round(m[10][0] + ux * fh * t - uy * fh * s), y = Math.round(m[10][1] + uy * fh * t + ux * fh * s);
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
      const d = g.getImageData(x, y, 1, 1).data; px.push([d[0] + d[1] + d[2], d[0], d[1], d[2]]);
    }
    if (px.length < 8) return null;
    px.sort((a, b) => a[0] - b[0]); const mid = px.slice(Math.floor(px.length * 0.2), Math.ceil(px.length * 0.7)), s = [0, 0, 0];
    mid.forEach((p) => { s[0] += p[1]; s[1] += p[2]; s[2] += p[3]; });
    return hexOf(s.map((v) => v / mid.length));
  }
  /* keep the face only: grey out everything outside the face outline grown by 12 % (spec 3.8) */
  function maskFace(canvas, m) {
    const rim = window.W_FACE_DATA.rim, g = canvas.getContext('2d'); let cx = 0, cy = 0;
    rim.forEach((i) => { cx += m[i][0] / rim.length; cy += m[i][1] / rim.length; });
    g.fillStyle = '#808080'; g.beginPath(); g.rect(0, 0, canvas.width, canvas.height);
    rim.forEach((i, j) => { const x = cx + (m[i][0] - cx) * 1.12, y = cy + (m[i][1] - cy) * 1.12; if (j) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath(); g.fill('evenodd');
  }

  async function faceRun(file) {
    let src; try { src = await decode(file); } catch (e) { return fail('unreadable'); }
    return guarded(async () => {
      step('find');
      const work = fit(src, 1280), scale = work.width / src.width;
      const pose = await poseOf(work);
      let found = null, crowd = false;
      for (const q of headCrops(src, pose, scale)) {
        const faces = await facesIn(square(src, q));
        if (faces.filter(strong).length > 1) crowd = true;
        if (!found && faces.length) found = { q, f: faces.slice().sort((a, b) => boxArea(b) - boxArea(a))[0] };
        if (found) break;
      }
      /* a second person anywhere in the frame */
      if (!crowd && (await facesIn(work)).filter(strong).length > 1) crowd = true;
      if (crowd) return fail('many-faces');
      if (!found) return fail('no-face');
      step('map');
      /* second pass: a tight square around the face outline, so the face fills most of the texture */
      const rim = window.W_FACE_DATA.rim, k = found.q.side / TEX, xs = rim.map((i) => found.f.mesh[i][0]), ys = rim.map((i) => found.f.mesh[i][1]);
      const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      const side = 1.6 * Math.max(x1 - x0, y1 - y0) * k;
      let q = { x: found.q.x + (x0 + x1) / 2 * k - side / 2, y: found.q.y + (y0 + y1) / 2 * k - side / 2, side }, tex = square(src, q);
      let f = (await facesIn(tex)).sort((a, b) => boxArea(b) - boxArea(a))[0];
      if (!f) { f = found.f; q = found.q; tex = square(src, q); }
      if (!strong(f)) return fail('no-face');
      const m = f.mesh, eyeTex = Math.hypot(m[33][0] - m[263][0], m[33][1] - m[263][1]), eyeSrc = eyeTex * q.side / TEX;
      if (eyeSrc < 40) return fail('too-small');
      const hp = headPose(m);
      if (Math.abs(hp.yaw) > 20 || Math.abs(hp.pitch) > 20) return fail('turned');
      step('build');
      const skin = sampleSkin(tex, m, eyeTex);
      if (skin.luma < 50 || skin.luma > 230) return fail('dark');
      const hair = sampleHair(tex, m), lm = [];
      for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { const v = Math.round(m[i][a] / TEX * UNIT); if (!isFinite(v)) return fail('no-face'); lm.push(v); }
      maskFace(tex, m);
      const textureBlob = await new Promise((res) => tex.toBlob(res, 'image/jpeg', 0.88));
      if (!textureBlob) return fail('unreadable', 'This browser could not prepare the face picture. Try another photo.');
      const r1 = (v) => Math.round(v * 10) / 10, level = eyeSrc >= 90 ? 'good' : 'low';
      return { ok: true, textureBlob, note: level === 'low' ? LOW : '',
        face: { lm, skinSampled: skin.hex, hair, quality: { level, eyeSpanPx: Math.round(eyeSrc), yaw: r1(hp.yaw), pitch: r1(hp.pitch), roll: r1(hp.roll), score: Math.round((f.faceScore || 0) * 100) / 100 } } };
    });
  }

  /* ---------- body proportions (spec 3.10) ---------- */
  async function personMask(canvas) {
    const h = await tool('seg'), t = await h.segmentation(canvas); if (!t) return null;
    try { const data = await t.data(), s = t.shape, hh = s[s.length - 3], ww = s[s.length - 2], ch = s[s.length - 1];
      return { ww, hh, sx: ww / canvas.width, sy: hh / canvas.height, on: (x, y) => x >= 0 && y >= 0 && x < ww && y < hh && data[(y * ww + x) * ch + ch - 1] > 127 }; }
    finally { h.tf.dispose(t); }
  }
  /* width (in photo pixels) of the run of person pixels on row y that contains x; lo/hi clip it */
  function runWidth(mask, x, y, lo, hi) {
    const my = Math.round(y * mask.sy); let mx = Math.round(x * mask.sx);
    if (!mask.on(mx, my)) { let hit = null; for (let d = 1; d <= 6 && hit === null; d++) { if (mask.on(mx + d, my)) hit = mx + d; else if (mask.on(mx - d, my)) hit = mx - d; } if (hit === null) return 0; mx = hit; }
    let a = mx, b = mx; while (mask.on(a - 1, my)) a--; while (mask.on(b + 1, my)) b++;
    if (lo != null) { a = Math.max(a, Math.round(lo * mask.sx)); b = Math.min(b, Math.round(hi * mask.sx)); }
    return Math.max(0, b - a + 1) / mask.sx;
  }
  async function bodyRun(file, heightCm) {
    const hCm = Number(heightCm); if (!isFinite(hCm) || hCm < 120 || hCm > 230) return fail('height');
    let src; try { src = await decode(file); } catch (e) { return fail('unreadable'); }
    return guarded(async () => {
      step('find');
      const work = fit(src, 1280), kp = await poseOf(work);
      if (!seen(kp, ['leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftEye', 'rightEye'])) return fail('no-body');
      step('map');
      const mask = await personMask(work); if (!mask) return fail('no-body');
      step('build');
      const mid = (a, b, ax) => (kp[a][ax] + kp[b][ax]) / 2, dist = (a, b) => Math.hypot(kp[a].x - kp[b].x, kp[a].y - kp[b].y);
      const flags = [], out = { shoulders: null, chest: null, waist: null, hips: null, inseam: null }, flag = (code, message) => { if (!flags.some((f) => f.code === code)) flags.push({ code, message }); };
      const feet = seen(kp, ['leftHeel', 'rightHeel']), yEye = mid('leftEye', 'rightEye', 'y'), ySh = mid('leftShoulder', 'rightShoulder', 'y'), yHip = mid('leftHip', 'rightHip', 'y'), xHip = mid('leftHip', 'rightHip', 'x'), xSh = mid('leftShoulder', 'rightShoulder', 'x');
      if (!feet) { flag('missing', 'Your feet are not clearly in the photo, so nothing could be measured. Stand back so you are in frame from head to feet.'); return { ok: true, measurements: out, plusMinus: PLUS_MINUS, build: null, flags }; }
      const yHeel = mid('leftHeel', 'rightHeel', 'y'); let yTop = 0;
      for (let y = 0; y < mask.hh; y++) { let n = 0; for (let x = 0; x < mask.ww && n < 3; x++) if (mask.on(x, y)) n++; if (n > 2) { yTop = y / mask.sy; break; } }
      const pxPerCm = ((yHeel - yEye) / 0.936 + (yHeel - yTop) * 0.98) / 2 / hCm;
      if (!(pxPerCm > 0.5)) return fail('no-body');
      const ring = (w, r) => Math.PI * (w / pxPerCm) * Math.sqrt((1 + r * r) / 2);
      const set = (key, v) => { const R = RANGE[key]; if (isFinite(v) && v >= R[0] && v <= R[1]) out[key] = Math.round(v); else flag('range', 'Some values came out outside a believable range and were left empty.'); };
      /* confidence checks: each one that fires leaves the fields it affects empty */
      const legRatio = (yHip - yEye) / (yHeel - yEye), perspective = Math.abs(legRatio - 0.44) > 0.04;
      if (perspective) flag('perspective', 'The camera was too close or too high, so leg length cannot be trusted. Inside leg was left empty. Put the camera at waist height, 2.5 to 3 metres away.');
      const tilt = Math.abs(Math.atan2(kp.leftShoulder.y - kp.rightShoulder.y, Math.abs(kp.leftShoulder.x - kp.rightShoulder.x)) * 180 / Math.PI), hipToSh = dist('leftHip', 'rightHip') / (dist('leftShoulder', 'rightShoulder') || 1);
      if (tilt > 6 || hipToSh < 0.5 || hipToSh > 0.85) flag('pose', 'You are not standing straight on to the camera, so widths may be off. Face the camera with your shoulders level.');
      const yWaist = ySh + 0.67 * (yHip - ySh), wSh = runWidth(mask, xSh, ySh), wWaist = runWidth(mask, (xSh + xHip) / 2, yWaist), hidden = wSh > 0 && wWaist > 0.95 * wSh;
      if (hidden) flag('clothing', 'Your arms or clothes hide your waist, so chest and waist were left empty. Wear fitted clothes and hold your arms slightly away from your body.');
      set('shoulders', 1.18 * dist('leftShoulder', 'rightShoulder') / pxPerCm);
      set('hips', ring(runWidth(mask, xHip, yHip), 0.72));
      if (!hidden) {
        set('waist', ring(wWaist, 0.74));
        set('chest', ring(runWidth(mask, xSh, ySh + 0.3 * (yHip - ySh), Math.min(kp.leftShoulder.x, kp.rightShoulder.x), Math.max(kp.leftShoulder.x, kp.rightShoulder.x)), 0.7));
      }
      if (!perspective) set('inseam', (yHeel - yHip) / pxPerCm - 0.055 * hCm);
      const b = out.chest ? out.chest / (94 * hCm / 170) : null;
      return { ok: true, measurements: out, plusMinus: PLUS_MINUS, build: b == null ? null : b < 0.96 ? 'slim' : b > 1.05 ? 'broad' : 'regular', flags };
    });
  }

  /* one analysis at a time; every failure comes back as a plain message */
  async function once(onStep, fn) {
    if (busy) return fail('busy');
    busy = true; step = typeof onStep === 'function' ? (s) => { try { onStep(s); } catch (e) { /* caller problem */ } } : () => {};
    let timer = 0; const slow = new Promise((res) => { timer = setTimeout(() => res(fail('load-failed', 'Analysing the photo took too long on this device. Reload the page and try again, or keep the plain avatar.')), 120000); });
    try { step('tools'); return await Promise.race([fn(), slow]); }
    catch (e) { console.error('likeness', e); return fail('load-failed'); }
    finally { clearTimeout(timer); busy = false; step = () => {}; }
  }

  W.likeness = {
    messages: MSG,
    /* fetch the tools (about 10 MB, first time only) and warm the models up. Resolves true, or false when they cannot start. */
    async load(onStep) { const r = await once(onStep, () => guarded(async () => { await tool('body'); await tool('face'); return { ok: true }; })); return r.ok === true; },
    face(file, onStep) { return once(onStep, () => faceRun(file)); },
    body(file, heightCm, onStep) { return once(onStep, () => bodyRun(file, heightCm)); },
    /* body pose points for a full-length photo, as shares of its width and height: {ok, kp:{leftShoulder:{x,y,s},...}} */
    pose(file, onStep) { return once(onStep, async () => { let src; try { src = await decode(file); } catch (e) { return fail('unreadable'); }
      return guarded(async () => { step('find'); const work = fit(src, 1280), kp = await poseOf(work); if (!seen(kp, ['leftShoulder', 'rightShoulder', 'leftHip', 'rightHip'], 0.4)) return fail('no-body');
        const n = {}; for (const k in kp) n[k] = { x: +(kp[k].x / work.width).toFixed(4), y: +(kp[k].y / work.height).toFixed(4), s: +kp[k].s.toFixed(2) }; return { ok: true, kp: n }; }); }); },
    /* Called when the view is left. The models stay loaded for the next scan: the library keeps them in its own caches, and freeing
       them makes every later scan fail (tested). They hold about 10 MB until the page is closed. Nothing about the user is kept here. */
    release() { step = () => {}; }
  };
})();
