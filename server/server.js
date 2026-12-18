/* Wearly server: serves the web app and runs AI try-on through a provider, keeping the provider key on the server.
   No dependencies: Node 18 or newer. Configure with environment variables (see README.md). */
'use strict';
const http = require('http'); const fs = require('fs'); const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const PRUNA_KEY = process.env.PRUNA_KEY || '';
const PRUNA_BASE = (process.env.PRUNA_BASE || 'https://api.pruna.ai/v1').replace(/\/$/, '');
const PRUNA_TURBO = process.env.PRUNA_TURBO !== 'false';
const PROVIDER = (process.env.TRYON_PROVIDER || (PRUNA_KEY ? 'pruna' : process.env.FAL_KEY ? 'fal' : 'none')).toLowerCase();   // pruna | fal | mock | none
const FAL_KEY = process.env.FAL_KEY || '';
const FAL_MODEL = process.env.FAL_MODEL || 'fal-ai/fashn/tryon/v1.6';
const FAL_MODE = process.env.FAL_MODE || 'balanced';
const GEMINI_KEY = process.env.GEMINI_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || '';
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
const AI_PROVIDER = (process.env.AI_PROVIDER || (GEMINI_KEY ? 'gemini' : ANTHROPIC_KEY ? 'anthropic' : 'none')).toLowerCase();   // gemini | anthropic | mock | none
const AI_DAILY_CAP = Number(process.env.AI_DAILY_CAP) || 1000;
const AI_PER_IP_HOUR = Number(process.env.AI_PER_IP_HOUR) || 60;
const HF_ID = process.env.HIGGSFIELD_KEY_ID || '';
const HF_SECRET = process.env.HIGGSFIELD_KEY_SECRET || '';
const HF_BASE = (process.env.HIGGSFIELD_BASE || 'https://api.higgsfield.ai').replace(/\/$/, '');
const HF_MODEL = (process.env.HIGGSFIELD_MODEL || 'wan/v2.6/image-to-video').replace(/^\//, '');
const HF_DURATION = Number(process.env.HIGGSFIELD_DURATION) || 5;
const HF_RESOLUTION = process.env.HIGGSFIELD_RESOLUTION || '720p';
const ANIMATE_PROVIDER = (process.env.ANIMATE_PROVIDER || (HF_ID && HF_SECRET ? 'higgsfield' : 'none')).toLowerCase();   // higgsfield | mock | none
const ANIMATE_DAILY_CAP = Number(process.env.ANIMATE_DAILY_CAP) || 30;
const ANIMATE_PER_IP_HOUR = Number(process.env.ANIMATE_PER_IP_HOUR) || 5;
const DAILY_CAP = Number(process.env.TRYON_DAILY_CAP) || 200;          // total generations per day, a cost guard
const PER_IP_HOUR = Number(process.env.TRYON_PER_IP_HOUR) || 20;
const MAX_BODY = 30 * 1024 * 1024;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

/* ---------- small helpers ---------- */
const send = (res, code, body, headers) => { const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, Object.assign({ 'Content-Type': typeof body === 'string' || Buffer.isBuffer(body) ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store' }, headers || {})); res.end(data); };
const readJson = (req) => new Promise((resolve, reject) => { let size = 0; const chunks = [];
  req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(Object.assign(new Error('bad json'), { code: 400 })); } });
  req.on('error', reject); });
const isImageDataUrl = (s) => typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 9 * 1024 * 1024;
const ipOf = (req) => String((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || 'unknown').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- usage guards (in memory: resets when the server restarts) ---------- */
const hits = new Map(); let day = '', dayCount = 0;
function allow(ip) {
  const today = new Date().toISOString().slice(0, 10); if (today !== day) { day = today; dayCount = 0; }
  if (dayCount >= DAILY_CAP) return 'The daily try-on limit for this app has been reached. Try again tomorrow.';
  const now = Date.now(); const list = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= PER_IP_HOUR) return 'You have reached the hourly try-on limit. Try again later.';
  list.push(now); hits.set(ip, list); dayCount++; return null;
}

/* ---------- AI assistant (reads photos, answers stylist questions) ---------- */
const aiHits = new Map(); let aiDay = '', aiCount = 0;
function allowAi(ip) {
  const today = new Date().toISOString().slice(0, 10); if (today !== aiDay) { aiDay = today; aiCount = 0; }
  if (aiCount >= AI_DAILY_CAP) return 'The daily AI limit for this app has been reached. Try again tomorrow.';
  const now = Date.now(); const list = (aiHits.get(ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= AI_PER_IP_HOUR) return 'You have reached the hourly AI limit. Try again later.';
  list.push(now); aiHits.set(ip, list); aiCount++; return null;
}
async function askAi(prompt, images, wantJson) {
  if (AI_PROVIDER === 'mock') return wantJson ? '{"garments": []}' : 'Test mode answer.';
  const imgs = images.map((d) => { const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(d); return { type: m[1], data: m[2] }; });
  if (AI_PROVIDER === 'gemini') {
    const body = { contents: [{ role: 'user', parts: [{ text: prompt }].concat(imgs.map((i) => ({ inline_data: { mime_type: i.type, data: i.data } }))) }], generationConfig: Object.assign({ temperature: 0.2 }, wantJson ? { responseMimeType: 'application/json' } : {}) };
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(GEMINI_MODEL) + ':generateContent', { method: 'POST', headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw Object.assign(new Error('AI provider refused (' + r.status + '): ' + (await r.text()).slice(0, 300)), { code: r.status === 429 ? 429 : 502 });
    const j = await r.json(); const parts = (((j.candidates || [])[0] || {}).content || {}).parts || []; const text = parts.map((p) => p.text || '').join(''); if (!text) throw new Error('AI provider returned no text'); return text;
  }
  if (AI_PROVIDER === 'anthropic') {
    const content = imgs.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })).concat([{ type: 'text', text: prompt }]);
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' }, body: JSON.stringify({ model: ANTHROPIC_MODEL, max_tokens: 2000, messages: [{ role: 'user', content }] }) });
    if (!r.ok) throw Object.assign(new Error('AI provider refused (' + r.status + '): ' + (await r.text()).slice(0, 300)), { code: r.status === 429 ? 429 : 502 });
    const j = await r.json(); const text = (j.content || []).map((p) => p.text || '').join(''); if (!text) throw new Error('AI provider returned no text'); return text;
  }
  throw Object.assign(new Error('not configured'), { code: 503 });
}
const aiReady = () => AI_PROVIDER === 'mock' || (AI_PROVIDER === 'gemini' && !!GEMINI_KEY) || (AI_PROVIDER === 'anthropic' && !!ANTHROPIC_KEY);

/* ---------- animation: a still of the look becomes a short video (Higgsfield image-to-video) ---------- */
const jobs = new Map(); const anHits = new Map(); let anDay = '', anCount = 0;
function allowAnimate(ip) {
  const today = new Date().toISOString().slice(0, 10); if (today !== anDay) { anDay = today; anCount = 0; }
  if (anCount >= ANIMATE_DAILY_CAP) return 'The daily video limit for this app has been reached. Try again tomorrow.';
  const now = Date.now(); const list = (anHits.get(ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= ANIMATE_PER_IP_HOUR) return 'You have reached the hourly video limit. Try again later.';
  list.push(now); anHits.set(ip, list); anCount++; return null;
}
const hfAuth = () => ({ Authorization: 'Key ' + HF_ID + ':' + HF_SECRET });
async function animateStart(image, prompt) {
  if (ANIMATE_PROVIDER === 'mock') return { mock: Date.now() };
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(image); const type = m[1] === 'image/jpg' ? 'image/jpeg' : m[1];
  const up = await fetch(HF_BASE + '/files/generate-upload-url', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, hfAuth()), body: JSON.stringify({ content_type: type }) });
  if (!up.ok) throw new Error('upload address refused (' + up.status + '): ' + (await up.text()).slice(0, 200));
  const u = await up.json(); if (!u.upload_url || !u.public_url) throw new Error('no upload address');
  const put = await fetch(u.upload_url, { method: 'PUT', headers: Object.assign({ 'Content-Type': type }, u.upload_headers || {}), body: Buffer.from(m[2], 'base64') });   /* no API key sent to storage */
  if (!put.ok) throw new Error('photo upload failed (' + put.status + ')');
  const sub = await fetch(HF_BASE + '/' + HF_MODEL, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, hfAuth()), body: JSON.stringify({ prompt, image_url: u.public_url, duration: HF_DURATION, resolution: HF_RESOLUTION }) });
  if (!sub.ok) throw new Error('video request refused (' + sub.status + '): ' + (await sub.text()).slice(0, 300));
  const j = await sub.json(); if (!j.status_url) throw new Error('no status address'); return { statusUrl: j.status_url };
}
async function animateStatus(job) {
  if (job.mock) return Date.now() - job.mock > 1500 ? { status: 'completed', video: 'data:video/mp4;base64,AAAA' } : { status: 'in_progress' };
  if (job.statusUrl.indexOf(HF_BASE + '/') !== 0) throw new Error('unexpected status address');
  const r = await fetch(job.statusUrl, { headers: hfAuth() }); if (!r.ok) throw new Error('status refused (' + r.status + ')'); const j = await r.json();
  if (j.status === 'completed') { const url = j.video && j.video.url; if (!url || !/^https:\/\//.test(url)) throw new Error('no video in the result'); return { status: 'completed', video: url }; }
  if (j.status === 'queued' || j.status === 'in_progress') return { status: 'in_progress' };
  return { status: 'failed', reason: j.status === 'nsfw' ? 'The video service declined this image.' : 'The video could not be made.' };
}
const animateReady = () => ANIMATE_PROVIDER === 'mock' || (ANIMATE_PROVIDER === 'higgsfield' && !!HF_ID && !!HF_SECRET);
const ANIMATE_PROMPT = 'The person in the photo slowly turns a little to each side and shifts their weight naturally to show the outfit, like a fitting-room mirror check. Keep the same face, the same clothes with the same colours and logos, and the same background. Steady camera, soft natural light, realistic movement.';

/* ---------- providers ---------- */
const CATEGORY = { top: 'tops', layer: 'tops', bottom: 'bottoms', dress: 'one-pieces' };
async function falTryOn(person, garment, slot) {
  const input = { model_image: person, garment_image: garment, category: CATEGORY[slot] || 'auto', mode: FAL_MODE, garment_photo_type: 'auto', num_samples: 1 };
  const headers = { Authorization: 'Key ' + FAL_KEY, 'Content-Type': 'application/json' };
  const sub = await fetch('https://queue.fal.run/' + FAL_MODEL, { method: 'POST', headers, body: JSON.stringify(input) });
  if (!sub.ok) throw new Error('provider refused the request (' + sub.status + '): ' + (await sub.text()).slice(0, 300));
  const job = await sub.json(); if (!job.status_url || !job.response_url) throw new Error('provider gave no job address');
  for (let i = 0; i < 90; i++) {                                   /* up to about 3 minutes */
    await sleep(2000); const st = await (await fetch(job.status_url, { headers })).json();
    if (st.status === 'COMPLETED') break; if (st.status && !/IN_QUEUE|IN_PROGRESS/.test(st.status)) throw new Error('provider job ended as ' + st.status);
    if (i === 89) throw new Error('provider took too long');
  }
  const out = await (await fetch(job.response_url, { headers })).json();
  const url = out && out.images && out.images[0] && out.images[0].url; if (!url) throw new Error('provider returned no image: ' + JSON.stringify(out).slice(0, 300));
  if (/^data:image\//.test(url)) return url;
  const img = await fetch(url); if (!img.ok) throw new Error('could not download the result');
  const type = (img.headers.get('content-type') || 'image/png').split(';')[0]; const buf = Buffer.from(await img.arrayBuffer());
  if (buf.length > 12 * 1024 * 1024) throw new Error('result too large'); return 'data:' + type + ';base64,' + buf.toString('base64');
}
const toBuffer = (dataUrl) => { const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(dataUrl); return { type: m[1], buf: Buffer.from(m[2], 'base64') }; };
const firstUrl = (v, depth) => { if (depth > 5 || v == null) return null; if (typeof v === 'string') return /^(https?:\/\/|data:image\/)/.test(v) ? v : null;
  if (Array.isArray(v)) { for (const x of v) { const u = firstUrl(x, depth + 1); if (u) return u; } return null; }
  if (typeof v === 'object') { for (const k of ['generation_url', 'output', 'outputs', 'image', 'images', 'url', 'result', 'data']) { if (k in v) { const u = firstUrl(v[k], depth + 1); if (u) return u; } } } return null; };
/* Pruna P-Image-Try-On: upload each photo, then one call dresses the person in every garment (up to 11). */
async function prunaUpload(dataUrl, name) {
  const f = toBuffer(dataUrl); const form = new FormData(); form.append('content', new Blob([f.buf], { type: f.type }), name + '.' + f.type.split('/')[1].replace('jpeg', 'jpg'));
  const r = await fetch(PRUNA_BASE + '/files', { method: 'POST', headers: { apikey: PRUNA_KEY }, body: form });
  if (!r.ok) throw new Error('upload refused (' + r.status + '): ' + (await r.text()).slice(0, 200));
  const j = await r.json(); const url = (j.urls && (j.urls.get || j.urls.download)) || j.url || (j.id ? PRUNA_BASE + '/files/' + j.id : null); if (!url) throw new Error('upload gave no file address: ' + JSON.stringify(j).slice(0, 200)); return url;
}
async function prunaTryOn(person, garments) {
  const personUrl = await prunaUpload(person, 'person'); const garmentUrls = []; for (let i = 0; i < garments.length; i++) garmentUrls.push(await prunaUpload(garments[i], 'garment' + (i + 1)));
  const r = await fetch(PRUNA_BASE + '/predictions', { method: 'POST', headers: { apikey: PRUNA_KEY, Model: 'p-image-try-on', 'Try-Sync': 'true', 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: { person_image: personUrl, garment_images: garmentUrls, turbo: PRUNA_TURBO, output_format: 'jpg' } }) });
  if (!r.ok) throw new Error('provider refused the request (' + r.status + '): ' + (await r.text()).slice(0, 300));
  const out = await r.json(); const url = firstUrl(out, 0); if (!url) throw new Error('provider returned no image: ' + JSON.stringify(out).slice(0, 300));
  if (/^data:image\//.test(url)) return url;
  const img = await fetch(url, { headers: url.indexOf(PRUNA_BASE) === 0 ? { apikey: PRUNA_KEY } : {} }); if (!img.ok) throw new Error('could not download the result (' + img.status + ')');
  const type = (img.headers.get('content-type') || 'image/jpeg').split(';')[0]; const buf = Buffer.from(await img.arrayBuffer());
  if (!/^image\//.test(type) || buf.length > 12 * 1024 * 1024) throw new Error('unexpected result'); return 'data:' + type + ';base64,' + buf.toString('base64');
}
async function tryOn(person, garments, slot) {
  if (PROVIDER === 'mock') { await sleep(400); return person; }     /* testing only: returns the person photo unchanged */
  if (PROVIDER === 'pruna') return prunaTryOn(person, garments);
  const garment = garments[0];
  if (PROVIDER === 'fal') return falTryOn(person, garment, slot);
  throw Object.assign(new Error('not configured'), { code: 503 });
}

/* ---------- routes ---------- */
async function api(req, res, url) {
  if (url.pathname === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true, tryon: PROVIDER === 'fal' ? !!FAL_KEY : PROVIDER === 'pruna' ? !!PRUNA_KEY : PROVIDER === 'mock', provider: PROVIDER, multi: PROVIDER === 'pruna' || PROVIDER === 'mock', test: PROVIDER === 'mock', ai: aiReady(), vision: aiReady(), animate: animateReady(), animateSeconds: HF_DURATION });
  if (url.pathname === '/api/ai' && req.method === 'POST') {
    const origin = req.headers.origin; if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'This endpoint only serves this app.' });
    if (!aiReady()) return send(res, 503, { error: 'AI features are not set up on this server yet.' });
    let body; try { body = await readJson(req); } catch (e) { return send(res, e.code || 400, { error: e.code === 413 ? 'Those photos are too large.' : 'The request could not be read.' }); }
    const prompt = typeof body.prompt === 'string' ? body.prompt.slice(0, 60000) : ''; const images = Array.isArray(body.images) ? body.images.slice(0, 4) : [];
    if (!prompt || !images.every(isImageDataUrl)) return send(res, 400, { error: 'Send a prompt and up to four photos as JPEG, PNG or WebP.' });
    const refused = allowAi(ipOf(req)); if (refused) return send(res, 429, { error: refused });
    try { return send(res, 200, { text: await askAi(prompt, images, !!body.json) }); }
    catch (e) { console.error('[ai]', e.message); return send(res, e.code === 429 ? 429 : e.code === 503 ? 503 : 502, { error: e.code === 429 ? 'The AI service is busy or over its free limit. Try again in a minute.' : 'The AI service could not answer. Try again.' }); }
  }
  if (url.pathname === '/api/animate' && req.method === 'POST') {
    const origin = req.headers.origin; if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'This endpoint only serves this app.' });
    if (!animateReady()) return send(res, 503, { error: 'Video is not set up on this server yet.' });
    let body; try { body = await readJson(req); } catch (e) { return send(res, e.code || 400, { error: e.code === 413 ? 'That picture is too large.' : 'The request could not be read.' }); }
    if (!isImageDataUrl(body.image)) return send(res, 400, { error: 'Send one picture as JPEG, PNG or WebP.' });
    const refused = allowAnimate(ipOf(req)); if (refused) return send(res, 429, { error: refused });
    try { const job = await animateStart(body.image, ANIMATE_PROMPT); const id = require('crypto').randomBytes(12).toString('hex'); job.at = Date.now(); jobs.set(id, job);
      for (const [k, v] of jobs) if (Date.now() - v.at > 3600000) jobs.delete(k); return send(res, 200, { job: id }); }
    catch (e) { console.error('[animate]', e.message); return send(res, 502, { error: 'The video service could not start this video. Try again.' }); }
  }
  if (url.pathname.indexOf('/api/animate/') === 0 && req.method === 'GET') {
    const job = jobs.get(url.pathname.slice('/api/animate/'.length)); if (!job) return send(res, 404, { error: 'That video request was not found. Start it again.' });
    try { const st = await animateStatus(job); if (st.status !== 'in_progress') jobs.delete(url.pathname.slice('/api/animate/'.length)); return send(res, 200, st); }
    catch (e) { console.error('[animate]', e.message); return send(res, 502, { error: 'The video service did not answer. Try again.' }); }
  }
  if (url.pathname === '/api/tryon' && req.method === 'POST') {
    const origin = req.headers.origin; if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'This endpoint only serves this app.' });
    if (PROVIDER === 'none' || (PROVIDER === 'fal' && !FAL_KEY) || (PROVIDER === 'pruna' && !PRUNA_KEY)) return send(res, 503, { error: 'AI try-on is not set up on this server yet.' });
    let body; try { body = await readJson(req); } catch (e) { return send(res, e.code || 400, { error: e.code === 413 ? 'Those photos are too large. Use smaller photos.' : 'The request could not be read.' }); }
    const garments = Array.isArray(body.garments) ? body.garments : (body.garment ? [body.garment] : []);
    if (!isImageDataUrl(body.person) || !garments.length || garments.length > 8 || !garments.every(isImageDataUrl)) return send(res, 400, { error: 'Send a person photo and one to eight garment photos as JPEG, PNG or WebP.' });
    const slot = ['top', 'layer', 'bottom', 'dress'].includes(body.slot) ? body.slot : 'top';
    const refused = allow(ipOf(req)); if (refused) return send(res, 429, { error: refused });
    try { return send(res, 200, { image: await tryOn(body.person, garments, slot) }); }
    catch (e) { console.error('[tryon]', e.message); return send(res, e.code || 502, { error: e.code === 503 ? 'AI try-on is not set up on this server yet.' : 'The try-on service could not make this image. Try again, or try a clearer garment photo.' }); }
  }
  return send(res, 404, { error: 'Not found' });
}
function statics(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let rel; try { rel = decodeURIComponent(url.pathname); } catch (e) { return send(res, 400, 'Bad path'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel)); if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => { if (err || !st.isFile()) return send(res, 404, 'Not found');
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': /vendor\//.test(rel) ? 'public, max-age=604800' : 'no-cache' });
    if (req.method === 'HEAD') return res.end(); fs.createReadStream(file).pipe(res); });
}
http.createServer((req, res) => { let url; try { url = new URL(req.url, 'http://x'); } catch (e) { return send(res, 400, 'Bad request'); }
  if (url.pathname.startsWith('/api/')) api(req, res, url).catch((e) => { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Server error' }); });
  else statics(req, res, url);
}).listen(PORT, () => console.log('Wearly server on port ' + PORT + ' (try-on provider: ' + PROVIDER + ')'));
