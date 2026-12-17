// Prueba visual de las portadas: en CADA pantalla del panel, con tema claro y oscuro, todo botón o link dentro de la portada negra se tiene que ver
// (texto con contraste suficiente contra su fondo) y no puede quedar fuera de la portada. Con una base simulada. Ejecutar: node tests/panel-portadas-visibles.test.mjs   (usa el Playwright instalado)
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





const mkCfg = () => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: true }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [{ id: 'l1', name: 'Uno', campaign: 'uno', channel: 'instagram', kind: 'pagina', ref: 'inicio', path: 'index.html', archived: false, created_at: '2026-12-01' }], billing_subscriptions: [], billing_payments: [], push_scheduled: [],
  items: [{ id: 'pp', section: 'popup', position: 0, active: false, created_at: '2026-12-01', data: { slot: 'popup', titulo: 'x' } }, { id: 'av', section: 'aviso', position: 0, active: true, created_at: '2026-12-01', data: { slot: 'aviso', texto: 'x' } }] },
  rpc: { links_stats: [], campaign_results: { days: 30, total: { visits: 0, acted: 0, wa: 0, cart: 0 }, with_campaign: { visits: 0, acted: 0 }, prev: {}, campaigns: [], channels: [], daily: [] } } });
const browser = await chromium.launch();
async function open(vp, theme) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mkCfg()) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs, ctx };
}
// Mide, para cada botón o link de la portada, el contraste del texto contra lo que tiene detrás (su fondo propio o, si es transparente, el de la portada)
const CHECK = () => {
  const lum = (r, g, b) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const rgba = s => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const a = m[1].split(',').map(x => parseFloat(x)); return [a[0], a[1], a[2], a.length > 3 ? a[3] : 1]; };
  const out = [];
  document.querySelectorAll('.ml-hero').forEach(h => {
    if (!h.offsetParent) return;
    const hr = h.getBoundingClientRect(); const base = [20, 16, 26]; // fondo oscuro de la portada
    h.querySelectorAll('button, a').forEach(b => {
      if (!b.offsetParent) return; const cs = getComputedStyle(b), r = b.getBoundingClientRect(); if (!r.width || !r.height) return;
      const fg = rgba(cs.color), bg = rgba(cs.backgroundColor);
      const mix = (c, under) => c.slice(0, 3).map((v, i) => v * c[3] + under[i] * (1 - c[3]));
      const under = mix(bg, base), text = mix(fg, under);
      const L1 = lum(...text), L2 = lum(...under), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const label = (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 30);
      out.push({ label, ratio: Math.round(ratio * 10) / 10, inside: r.left >= hr.left - 1 && r.right <= hr.right + 1 && r.top >= hr.top - 1 && r.bottom <= hr.bottom + 1 });
    });
  });
  return out;
};
const VIEWS = [['inicio', 'Inicio'], ['stats', 'Estadísticas'], ['links', 'Links y QR'], ['camp', 'Resultados'], ['aviso', 'Aviso'], ['popup', 'Popup'], ['news', 'Suscriptores'], ['push', 'Notificaciones'], ['redes', 'Piezas para redes'], ['cupones', 'Cupones'], ['comp', 'Competencia'], ['promos', 'Promociones'], ['productos', 'Catálogo'], ['eventos', 'Eventos'], ['hist', 'Historial'], ['estado', 'Estado'], ['team', 'Equipo'], ['plan', 'Mi plan'], ['help', 'Ayuda']];
const goTo = (p, k) => p.evaluate(x => { const q = s => document.querySelector(s); const hub = { popup: 'aviso', news: 'aviso', push: 'aviso', camp: 'links', faq: 'editor', sitio: 'editor', cupones: 'promos', cupones: 'promos' }[x]; const b = q('#nav [data-view=' + x + ']'); if (b) return b.click(); if (hub) { q('#nav [data-view=' + hub + ']').click(); const t = q('#hubtabs [data-view=' + x + ']'); if (t) t.click(); return; } const um = q('#um-menu [data-um=' + x + ']'); if (um) um.click(); else if (typeof window.__go === 'function') window.__go(x); }, k);
for (const theme of ['light', 'dark']) {
  const v = await open({ width: 1360, height: 900 }, theme); const p = v.p; let total = 0, buttons = 0; const bad = [];
  for (const [k, name] of VIEWS) {
    await goTo(p, k); await p.waitForTimeout(450);
    const r = await p.evaluate(CHECK); buttons += r.length;
    r.filter(x => x.ratio < 3 || !x.inside).forEach(x => bad.push(`${name}: "${x.label}" contraste ${x.ratio}${x.inside ? '' : ' (fuera de la portada)'}`)); total++;
  }
  ok(`tema ${theme === 'light' ? 'claro' : 'oscuro'}: todos los botones de las portadas se ven (${buttons} botones en ${total} pantallas)`, !bad.length && buttons > 10, bad.join(' | '));
  await v.ctx.close();
}
await browser.close();
