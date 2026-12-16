// Arranque del panel: los datos se piden en UNA consulta (no una por sección), con respaldo si hay 1000 filas o más; fuentes que no bloquean el primer dibujo; caché de archivos fijos.
// Ejecutar: node tests/panel-arranque.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
const FAKE = (cfg) => `(function(){
  const cfg = ${JSON.stringify(cfg)}; const db = (window.__db = cfg.tables); let seq = 0;
  const mk = (table) => { const st = { table, filters: {}, op: 'select', order: [] };
    const b = new Proxy(function(){}, { get(t, k) {
      if (k === 'then') return (res, rej) => Promise.resolve(run(st)).then(res, rej);
      if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve(run(st, true));
      if (k === 'insert' || k === 'update' || k === 'delete' || k === 'upsert') return (p) => { st.op = k; st.payload = p; return b; };
      if (k === 'eq') return (c, v) => { st.filters[c] = v; return b; };
      if (k === 'in') return (c, v) => { (st.ins = st.ins || {})[c] = v; return b; };
      if (k === 'order') return (c) => { st.order.push(c); return b; };
      if (k === 'select') return (c, o) => { st.opts = o; return b; };
      return () => b; } }); return b; };
  const match = (st, r) => Object.entries(st.filters).every(([k, v]) => r[k] === v) && Object.entries(st.ins || {}).every(([k, v]) => v.includes(r[k]));
  function run(st, one) { (window.__q = window.__q || []).push(st.table + ':' + JSON.stringify(st.filters));
    const rows = db[st.table] || (db[st.table] = []);
    if (st.op === 'insert') { const L = [].concat(st.payload).map(x => ({ id: 'n' + (++seq), created_at: new Date().toISOString(), position: 0, ...x })); rows.push(...L); return { data: one ? L[0] : L, error: null }; }
    if (st.op === 'update') { const hit = rows.filter(r => match(st, r)); hit.forEach(r => Object.assign(r, st.payload)); return { data: hit.map(r => ({ id: r.id })), error: null }; }
    if (st.op === 'upsert') { st.payload.forEach(u => { const r = rows.find(x => x.id === u.id); if (r) Object.assign(r, u); }); return { data: null, error: null }; }
    if (st.op === 'delete') { db[st.table] = rows.filter(r => !match(st, r)); return { data: null, error: null }; }
    let hit = rows.filter(r => match(st, r)); if (st.order.includes('position')) hit = hit.slice().sort((a, b) => a.position - b.position);
    if (st.opts && st.opts.head) return { data: null, error: null, count: hit.length };
    return one ? { data: hit[0] || null, error: null } : { data: JSON.parse(JSON.stringify(hit)), error: null }; }
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { email: cfg.email }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }), signOut: async () => ({}), getUser: async () => ({ data: { user: { email: cfg.email } } }) },
    from: mk, rpc: async (n, a) => { (window.__rpc = window.__rpc || []).push([n, a]); const v = (cfg.rpc || {})[n]; return { data: v && v.byDays ? (v.byDays[a.p_days] ?? null) : (v ?? null), error: null }; },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }), remove: async (l) => { (window.__removed = window.__removed || []).push(...l); return {}; } }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) } }) };
})();`;

const SECS = ['productos', 'eventos', 'comunidad', 'mayorista', 'promos', 'aviso', 'popup'];
const rows = (n, sec) => Array.from({ length: n }, (_, i) => ({ id: sec + i, section: sec, position: i, active: true, created_at: '2026-12-01T00:00:00Z', data: { nombre: sec + ' ' + i, slot: sec } }));
const mk = (extra = []) => ({ email: 'x@up.com', tables: { team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: true }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], items: [...rows(3, 'productos'), ...rows(2, 'eventos'), ...extra] }, rpc: {} });
const browser = await chromium.launch();
async function open(cfg) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.addInitScript(() => { try { localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(600);
  return { p, errs };
}

// 1) Arranque normal: una sola consulta a "items", sin filtrar por sección
let { p, errs } = await open(mk());
let q = await p.evaluate(() => window.__q.filter(x => x.startsWith('items:')));
ok('al arrancar se pide "items" UNA sola vez, sin filtro por sección', q.length === 1 && q[0] === 'items:{}', JSON.stringify(q));
await p.click('#nav [data-view=productos]'); await p.waitForTimeout(400);
const body1 = await p.evaluate(() => document.body.innerText);
ok('igual se cargan todas las secciones: el Catálogo muestra sus 3 productos', ['productos 0', 'productos 1', 'productos 2'].every(x => body1.includes(x)) && !body1.includes('productos 3'));
await p.click('#nav [data-view=eventos]'); await p.waitForTimeout(400);
const body2 = await p.evaluate(() => document.body.innerText);
ok('y Eventos muestra sus 2 eventos, sin mezclar secciones', body2.includes('eventos 0') && body2.includes('eventos 1') && !body2.includes('productos 0'));
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// 2) Con 1000 filas o más (tope de la API) vuelve a pedir sección por sección para no perder datos
({ p, errs } = await open(mk(rows(1000, 'comunidad'))));
q = await p.evaluate(() => window.__q.filter(x => x.startsWith('items:')));
ok('si hay 1000 filas o más, vuelve a pedir sección por sección (respaldo)', q.length > 2 && q.some(x => x === 'items:{"section":"productos"}'), q.length + ' pedidos');
await p.close();

// 3) Fuentes que no bloquean el primer dibujo; el logo de la pantalla de ingreso no se baja si ya hay sesión
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const fl = html.match(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/)[0];
ok('las fuentes de Google se cargan sin bloquear el primer dibujo (media=print + onload) y con respaldo <noscript>', /media="print"/.test(fl) && /onload="this\.media='all'"/.test(fl) && /<noscript><link href="https:\/\/fonts\.googleapis\.com/.test(html));
ok('la imagen de fondo de la pantalla de ingreso es "lazy" (no se baja con la sesión abierta)', /<img class="lg-bg"[^>]*loading="lazy"/.test(html));

// 4) Caché
const vj = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers;
const hd = src => Object.fromEntries((vj.find(h => h.source === src) || { headers: [] }).headers.map(x => [x.key, x.value]));
ok('/vendor/ (con versión en el nombre) se cachea un año', /max-age=31536000/.test(hd('/vendor/(.*)')['Cache-Control'] || '') && /immutable/.test(hd('/vendor/(.*)')['Cache-Control'] || ''));
ok('imágenes fijas se cachean un día con revalidación en segundo plano', /max-age=86400/.test(Object.values(vj.filter(h => /assets/.test(h.source)).map(h => h.headers[0].value)).join()) && /stale-while-revalidate/.test(JSON.stringify(vj)));
ok('el service worker sigue sin caché y la política de seguridad sigue en la primera regla', /no-store/.test(hd('/sw.js')['Cache-Control'] || '') && vj[0].source === '/(.*)' && vj[0].headers.some(h => h.key === 'Content-Security-Policy'));
ok('index.html y supabase-config.js no tienen regla de caché larga (siempre se revisan)', !vj.some(h => /index|supabase-config/.test(h.source)));
await browser.close();
