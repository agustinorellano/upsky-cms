// Prueba de los eventos en el panel: los que ya pasaron siguen en la lista pero avisan que la web no los muestra. Con una base simulada. Ejecutar: node tests/panel-eventos.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('AVISO axe-core no está instalado: se omite'); }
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
  function run(st, one) {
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






const d = (n, hh = '18:00') => { const x = new Date(Date.now() + n * 864e5); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const ev = (id, nombre, fecha, hora, extra = {}) => ({ id, section: 'eventos', position: 0, active: true, created_at: '2026-11-01', data: { nombre, fecha, hora, lugar: 'Plaza', ...extra } });
const ROWS = [ev('e1', 'Evento pasado', d(-3), '21:00'), ev('e2', 'Evento de mañana', d(1), '18:00'), ev('e3', 'Evento sin hora de ayer', d(-1), ''), ev('e4', 'Evento oculto pasado', d(-5), '10:00'), ev('e5', 'Evento sin fecha', '', '')];
ROWS[3].active = false;
const mkCfg = () => ({ email: 'x@up.com', tables: { team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: false }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [], push_scheduled: [], items: ROWS }, rpc: {} });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1360, height: 1200 } }); await ctx.addInitScript(() => { try { localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mkCfg()) }));
await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
await p.evaluate(() => document.querySelector('#nav [data-view=eventos]').click()); await p.waitForSelector('.admin-row'); await p.waitForTimeout(300);
const row = n => p.locator('.admin-row', { hasText: n });
ok('la lista de eventos muestra TODOS los cargados, también los que ya pasaron', (await p.locator('.admin-row').count()) === 5);
ok('un evento con fecha pasada avisa que no se ve en la web', /Ya pasó · no se ve en la web/.test(await row('Evento pasado').innerText()));
ok('un evento sin hora y de ayer también', /Ya pasó/.test(await row('Evento sin hora de ayer').innerText()));
ok('un evento de mañana no tiene el aviso', !/Ya pasó/.test(await row('Evento de mañana').innerText()));
ok('uno sin fecha tampoco', !/Ya pasó/.test(await row('Evento sin fecha').innerText()));
ok('uno oculto no repite el aviso (ya figura como oculto)', !/Ya pasó/.test(await row('Evento oculto pasado').innerText()) && /Oculto/.test(await row('Evento oculto pasado').innerText()));
ok('el aviso explica cómo volver a mostrarlo', /Cambiá la fecha/.test(await row('Evento pasado').locator('.chip.past').getAttribute('title')));
if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#section-view', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad: sin problemas', !a.length, a.join(' ')); }
ok('sin errores de JS', !errs.length, errs.join('|'));
await browser.close();
