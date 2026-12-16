/* Wearly: realistic 3D model of the user, imported as a .glb file made by an avatar service, shown with studio lighting.
   Stored as base64 text in the user's private space (or in this browser when there is no asset store). */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;
  const MAX = 22 * 1024 * 1024;
  const CDN = new URL('vendor/three/', (document.currentScript && document.currentScript.src) || location.href).href;
  const mounts = new Set(); let cached = null;

  function script(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); }); }
  let libs = null;
  function loadLibs() {
    if (!window.THREE) return Promise.reject(new Error('The 3D engine did not load. Check your connection and reload.'));
    if (!libs) libs = (window.THREE.GLTFLoader ? Promise.resolve() : script(CDN + 'GLTFLoader.js')).then(() => (window.THREE.RoomEnvironment ? null : script(CDN + 'RoomEnvironment.js').catch(() => null))).catch((e) => { libs = null; throw new Error('The model viewer did not load. Check your connection and try again.'); });
    return libs;
  }
  function toB64(buf) { const u = new Uint8Array(buf); let out = ''; const step = 0x8000 * 3; for (let i = 0; i < u.length; i += step) out += btoa(String.fromCharCode.apply(null, u.subarray(i, i + step))); return out; }
  function fromB64(txt) { const bin = atob(txt.replace(/\s+/g, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
  function idb(mode, fn) { return new Promise((res, rej) => { let rq; try { rq = indexedDB.open('wearly-models', 1); } catch (e) { rej(e); return; }
    rq.onupgradeneeded = () => rq.result.createObjectStore('m'); rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => { const tx = rq.result.transaction('m', mode); const r = fn(tx.objectStore('m')); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }; }); }
  const assetsApi = () => (window.claude && window.claude.use) ? window.claude.use('assets').catch(() => null) : Promise.resolve(null);
  const info = () => W.store.profile().realModel || null;

  /* reads the JSON part of a .glb to check it before storing */
  function inspect(buf) {
    const dv = new DataView(buf); if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546C67) throw new Error('That is not a .glb file. Export your avatar as GLB (binary glTF) and try again.');
    const len = dv.getUint32(12, true); let json; try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))); } catch (e) { throw new Error('That .glb file could not be read.'); }
    const need = (json.extensionsRequired || []).filter((x) => /draco|meshopt|basisu/i.test(x));
    if (need.length) throw new Error('This file uses compression the app cannot open (' + need.join(', ') + '). Export it again without Draco or Meshopt compression.');
    if (!(json.meshes || []).length) throw new Error('That file has no 3D model in it.');
  }

  async function importFile(file) {
    if (!file) return; if (file.size > MAX) throw new Error('That file is ' + Math.round(file.size / 1048576) + ' MB. The limit is 22 MB: export a lighter version (smaller textures).');
    const buf = await file.arrayBuffer(); inspect(buf);
    await loadLibs(); await parse(buf); /* proves it opens before anything is saved */
    const old = info(); const a = await assetsApi(); let ref;
    if (a && W.caps.assets) { const up = await a.upload(new Blob([toB64(buf)], { type: 'text/plain' })); ref = 'asset:' + up.id; }
    else { await idb('readwrite', (s) => s.put(buf, 'me')); ref = 'local'; }
    await W.store.saveProfile({ realModel: { ref, name: String(file.name || 'model.glb').slice(0, 80), bytes: file.size, addedAt: W.today() } });
    cached = buf; if (old && old.ref !== ref) drop(old.ref);
  }
  async function drop(ref) { try { if (ref === 'local') await idb('readwrite', (s) => s.delete('me')); else if (ref && ref.indexOf('asset:') === 0) { const a = await assetsApi(); if (a) await a.delete(ref.slice(6)); } } catch (e) { /* already gone */ } }
  async function remove() { const m = info(); if (!m) return; const p = Object.assign({}, W.store.profile()); delete p.realModel; await W.store.put('profile', p); cached = null; await drop(m.ref); }
  async function bytes() {
    if (cached) return cached; const m = info(); if (!m) throw new Error('No model saved.');
    if (m.ref === 'local') { const b = await idb('readonly', (s) => s.get('me')); if (!b) throw new Error('The saved model is not in this browser any more. Import it again.'); cached = b; }
    else { const r = await fetch('/_blob/' + m.ref.slice(6)); if (!r.ok) throw new Error('The saved model could not be loaded.'); cached = fromB64(await r.text()); }
    return cached;
  }
  function parse(buf) { return new Promise((res, rej) => { try { new window.THREE.GLTFLoader().parse(buf.slice(0), '', (g) => res(g), (e) => rej(new Error('This model could not be opened. Try exporting it again as GLB.'))); } catch (e) { rej(new Error('This model could not be opened. Try exporting it again as GLB.')); } }); }

  /* mount(el, {height}) -> {setAngle(deg), dispose()} . Draws the saved model with studio lighting; drag or arrow keys turn it. */
  function mount(el, opts) {
    opts = opts || {}; const T = window.THREE; let dead = false, renderer = null, raf = 0, root = null, angle = 0, env = null, ro = null;
    const height = opts.height || 460; el.style.height = height + 'px'; el.style.position = 'relative'; el.style.touchAction = 'pan-y';
    const note = h('div', { style: { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', textAlign: 'center' }, class: 'small muted' }, W.ui.spinner('Loading your model'));
    el.appendChild(note);
    const fail = (msg) => { note.textContent = msg; };
    let scene, camera; const draw = () => { raf = 0; if (!dead && renderer && root) { root.rotation.y = angle * Math.PI / 180; renderer.render(scene, camera); } };
    const ask = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const handle = { setAngle(d) { angle = d; ask(); }, dispose() { if (dead) return; dead = true; mounts.delete(handle); if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect();
      if (root) root.traverse((o) => { if (o.geometry) o.geometry.dispose(); const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach((m) => { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); }); });
      if (env) env.dispose(); if (renderer) { renderer.dispose(); if (renderer.domElement.parentNode) renderer.domElement.remove(); } el.textContent = ''; } };
    mounts.add(handle);
    (async () => {
      try {
        await loadLibs(); const buf = await bytes(); const g = await parse(buf); if (dead) return;
        try { renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { fail('This device cannot show 3D here.'); return; }
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.physicallyCorrectLights = true;
        scene = new T.Scene(); camera = new T.PerspectiveCamera(28, 1, 0.01, 100);
        if (T.RoomEnvironment && T.PMREMGenerator) { const pm = new T.PMREMGenerator(renderer); env = pm.fromScene(new T.RoomEnvironment(), 0.04).texture; scene.environment = env; pm.dispose(); }
        scene.add(new T.HemisphereLight(0xffffff, 0x8a8a90, env ? 0.6 : 2.2));
        const key = new T.DirectionalLight(0xfff4e8, 2.6); key.position.set(1.2, 2.2, 2.4); scene.add(key);
        const rim = new T.DirectionalLight(0xdfe8ff, 1.6); rim.position.set(-1.8, 1.6, -2.2); scene.add(rim);
        const fill = new T.DirectionalLight(0xffffff, 0.7); fill.position.set(-1.6, 0.6, 1.6); scene.add(fill);
        const model = g.scene || (g.scenes && g.scenes[0]); const box = new T.Box3().setFromObject(model); const size = box.getSize(new T.Vector3()); const c = box.getCenter(new T.Vector3());
        model.position.set(-c.x, -box.min.y, -c.z); root = new T.Group(); root.add(model); scene.add(root);
        const hgt = size.y || 1; const tanF = Math.tan((camera.fov * Math.PI / 180) / 2); const span = Math.max(size.x, size.z) || 1;
        const place = () => { const dist = Math.max((hgt * 0.56) / tanF, (span * 0.56) / (tanF * camera.aspect)); camera.position.set(0, hgt * 0.52, dist + span * 0.5); camera.lookAt(0, hgt * 0.5, 0); };
        const fit = () => { const w = el.clientWidth || 300; renderer.setSize(w, height, false); camera.aspect = w / height; place(); camera.updateProjectionMatrix(); ask(); };
        const cv = renderer.domElement; cv.style.width = '100%'; cv.style.height = height + 'px'; cv.style.display = 'block'; cv.style.cursor = 'grab'; cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Your realistic 3D model. Drag, or press the left and right arrow keys, to turn it.');
        note.remove(); el.appendChild(cv); fit(); if (window.ResizeObserver) { ro = new ResizeObserver(fit); ro.observe(el); }
        let px = null; cv.addEventListener('pointerdown', (e) => { px = e.clientX; cv.setPointerCapture(e.pointerId); });
        cv.addEventListener('pointermove', (e) => { if (px == null) return; angle = (angle + (e.clientX - px) * 0.6) % 360; px = e.clientX; ask(); });
        const up = () => { px = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
        cv.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { angle -= 15; ask(); e.preventDefault(); } else if (e.key === 'ArrowRight') { angle += 15; ask(); e.preventDefault(); } });
      } catch (e) { console.error(e); if (!dead) fail(e && e.message ? e.message : 'Your model could not be shown.'); }
    })();
    return handle;
  }

  W.realModel = { has: () => !!info(), info, import: importFile, remove, mount, unmountAll() { Array.from(mounts).forEach((m) => m.dispose()); } };
})();
