// Prueba de los desplegables modernos: todos los <select> del panel se ven con la flechita propia y esquinas redondeadas, en tema claro y oscuro, sin romper
// la accesibilidad, y funcionan con el teclado y con el mouse. Con una base simulada. Ejecutar: node tests/panel-selects.test.mjs   (usa el Playwright instalado)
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






const ROWS = [
  { id: 'pd1', section: 'productos', position: 0, active: true, created_at: '2026-12-01', data: { nombre: '1 pack de energizante', tipo: 'Pack', precio: 14500 } },
  { id: 'pd2', section: 'productos', position: 1, active: true, created_at: '2026-12-01', data: { nombre: '1 vaso UP SKY', tipo: 'Vaso', precio: 3200 } },
  { id: 'pr1', section: 'promos', position: 0, active: true, created_at: '2026-12-01', data: { nombre: 'Verano', descuento: 10 } }];
const mkCfg = () => ({ email: 'x@up.com', tables: { team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: false }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [], push_scheduled: [], items: ROWS }, rpc: {} });
const browser = await chromium.launch();
async function open(theme) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } }); await ctx.addInitScript((t) => { try { localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mkCfg()) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs, ctx };
}
const nav = (p, k) => p.evaluate(x => document.querySelector(`#nav [data-view=${x}]`).click(), k);
const STYLE = (p) => p.evaluate(() => [...document.querySelectorAll('select')].filter(s => s.offsetParent).map(s => { const c = getComputedStyle(s); return { id: s.id || s.name || s.getAttribute('aria-label'), app: c.appearance, bg: c.backgroundImage.startsWith('url('), rad: parseFloat(c.borderTopLeftRadius), pr: parseFloat(c.paddingRight) }; }));
for (const theme of ['light', 'dark']) {
  const v = await open(theme); const p = v.p; const T = theme === 'light' ? 'claro' : 'oscuro';
  await nav(p, 'redes'); await p.waitForSelector('#rd-cv', { state: 'attached' }); await p.waitForTimeout(500); await p.locator('[data-rd-tpl=producto]').click(); await p.waitForTimeout(400);
  let st = await STYLE(p);
  ok(`(${T}) el desplegable de "Elegí cuál" tiene flechita propia, esquinas redondeadas y lugar para la flecha`, st.length >= 1 && st.every(s => s.app !== 'auto' && s.bg && s.rad >= 10 && s.pr >= 32), JSON.stringify(st));
  const sel = p.locator('#rd-src');
  ok(`(${T}) se puede elegir con el mouse (y la placa se actualiza)`, await (async () => { await sel.selectOption('pd2'); await p.waitForTimeout(500); return (await p.inputValue('[data-rdf=title]')) === '1 vaso UP SKY'; })());
  await sel.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  ok(`(${T}) se puede cambiar con el teclado`, (await sel.inputValue()) === 'pd1' && (await p.inputValue('[data-rdf=title]')) === '1 pack de energizante');
  const picker = await p.evaluate(() => { const s = document.querySelector('#rd-src'); if (!CSS.supports('appearance', 'base-select')) return 'nativo'; const c = getComputedStyle(s, '::picker(select)'); return { rad: parseFloat(c.borderTopLeftRadius), shadow: c.boxShadow !== 'none' }; });
  ok(`(${T}) la lista abierta es redondeada y con sombra (o usa la del navegador si no se puede)`, picker === 'nativo' || (picker.rad >= 12 && picker.shadow), JSON.stringify(picker));
  // otros desplegables: promos (Aplica a) y notificaciones (Repetir)
  await nav(p, 'promos'); await p.waitForTimeout(400); await p.locator('#new-item').click(); await p.waitForSelector('#item-dialog[open]'); await p.waitForTimeout(300);
  st = await STYLE(p);
  ok(`(${T}) el formulario de promociones también (Aplica a)`, st.length >= 1 && st.every(s => s.app !== 'auto' && s.bg && s.rad >= 10), JSON.stringify(st));
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#item-dialog', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok(`(${T}) accesibilidad del formulario con desplegable: sin problemas`, !a.length, a.join(' ')); }
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await nav(p, 'aviso'); await p.waitForTimeout(300); await p.locator('#hubtabs [data-view=push]').click(); await p.waitForSelector('#ps-repeat'); st = await STYLE(p);
  ok(`(${T}) y el de "Repetir" en notificaciones`, st.some(s => s.id === 'ps-repeat' && s.app !== 'auto' && s.bg));
  ok(`(${T}) sin errores de JS`, !v.errs.length, v.errs.join('|')); await v.ctx.close();
}
await browser.close();
