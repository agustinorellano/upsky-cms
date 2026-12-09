// Prueba de las portadas de todas las pantallas del panel (título, números y celular), con una base simulada.
// Ejecutar: node tests/panel-portadas.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };

const FAKE = (cfg) => `(function(){
  const cfg = ${JSON.stringify(cfg)};
  const mk = (table) => { const st = { table, filters: {} };
    const b = new Proxy(function(){}, { get(t, k) {
      if (k === 'then') return (res, rej) => Promise.resolve(run(st)).then(res, rej);
      if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve(run(st, true));
      if (k === 'eq') return (c, v) => { st.filters[c] = v; return b; };
      if (k === 'select') return (c, o) => { st.opts = o; return b; };
      return () => b; } }); return b; };
  function run(st, one) {
    const hit = (cfg.tables[st.table] || []).filter(r => Object.entries(st.filters).every(([k, v]) => r[k] === v));
    if (st.opts && st.opts.head) return { data: null, error: null, count: hit.length };
    return one ? { data: hit[0] || null, error: null } : { data: hit, error: null }; }
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { email: cfg.email }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }), signOut: async () => ({}), getUser: async () => ({ data: { user: { email: cfg.email } } }) },
    from: mk, rpc: async (n) => ({ data: (cfg.rpc || {})[n] ?? null, error: null }),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }) }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) } }) };
})();`;

const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
const item = (id, section, active, data) => ({ id, section, active, position: 1, created_at: '2026-11-01', data });
const cfg = { email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Cliente', is_support: false }, { email: 'ed@up.com', role: 'editor', name: 'Ed', is_support: false }, { email: 'sop@c.com', role: 'admin', name: 'Soporte', is_support: true }],
  items: [item('p1', 'productos', true, { nombre: 'Pack x6', precio: 9000 }), item('p2', 'productos', true, { nombre: 'Pack x12', precio: 17000 }), item('p3', 'productos', false, { nombre: 'Vaso', precio: 3000 }),
          item('e1', 'eventos', true, { nombre: 'Noche UP SKY', fecha: '2026-12-20' })],
  item_history: [1, 2, 3].map(i => ({ id: i, item_id: 'p1', section: 'productos', action: 'update', changed_at: ago(Math.max(i, Math.min(i * 30, Math.floor((Date.now() - new Date().setHours(0, 0, 0, 0)) / 60e3) - 1))), changed_by: 'x@up.com', data: { nombre: 'Pack x6' }, prev: null })),
  health_checks: ['sitio', 'panel', 'base', 'contenido', 'archivos'].flatMap((t) => [1, 6, 11].map(m => ({ target: t, ok: true, ms: 100, checked_at: ago(m) }))), app_errors: [], marketing_links: [] },
  rpc: { analytics_summary: { days: 30, views: 10, visitors: 5, whatsapp: 1, cart: 1, daily: [], pages: [], products: [], devices: [] }, links_stats: [] } };

const browser = await chromium.launch();
async function open(vp) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs };
}
// [cómo se llega, título esperado, kicker esperado, texto que debe aparecer en los números]
const nav = (k) => async p => { await p.evaluate(x => ((q, b, h) => b ? b.click() : h && (q('#nav [data-view=' + h + ']').click(), (q('#hubtabs [data-view=' + x + ']') || { click() {} }).click()))(s => document.querySelector(s), document.querySelector(`#nav [data-view=${x}]`), { popup: 'aviso', news: 'aviso', camp: 'links', faq: 'editor', sitio: 'editor', cupones: 'promos' }[x]), k); };
const um = (k) => async p => { await p.click('#um-btn'); await p.click(`[data-um=${k}]`); };
const VIEWS = [
  ['productos', nav('productos'), 'Catálogo', 'CONTENIDO', ['3elementos', '2visibles en el sitio', '1ocultos o programados']],
  ['eventos', nav('eventos'), 'Eventos', 'CONTENIDO', ['1elemento', '1visible en el sitio']],
  ['negocios', async p => { await p.evaluate(() => (document.querySelector('#nav [data-view=mayorista]') || document.querySelector('#nav [data-view=negocios]') || document.querySelector('#nav [data-nk=negocios]')).click()); }, 'Para negocios · Precios', 'CONTENIDO', ['0elementos']],
  ['comunidad', nav('comunidad'), 'Comunidad', 'CONTENIDO', ['0elementos']],
  ['promos', nav('promos'), 'Promociones', 'MARKETING', ['0elementos']],
  ['links', nav('links'), 'Links y QR', 'MARKETING', ['0links activos']],
  ['comp', nav('comp'), 'Competencia', 'MARKETING', []], // en fábrica para el cliente (ver panel-labs.test.mjs)
  ['stats', nav('stats'), 'Estadísticas', 'MÉTRICAS', []],
  ['hist', nav('hist'), 'Historial', 'REGISTRO', ['3cambios registrados', '3cambios hoy']],
  ['equipo', um('team'), 'Equipo del sitio', 'AJUSTES', ['2 de 3usuarios', '1administrador', '1editor']],
  ['estado', um('estado'), 'Estado del sitio', 'AJUSTES', ['5 de 5servicios funcionando', '100%disponibilidad (24 h)']],
  ['plan', um('plan'), 'Mi plan', 'SUSCRIPCIÓN', []],
  ['ayuda', um('help'), 'Ayuda', 'PANEL DE ADMINISTRACIÓN', ['guías paso a paso', 'preguntas frecuentes']],
];
for (const [vp, label] of [[{ width: 1440, height: 900 }, 'escritorio'], [{ width: 390, height: 844 }, 'celular']]) {
  const { p, errs } = await open(vp); let first = true;
  for (const [key, go, title, kick, kpis] of VIEWS) {
    await go(p); await p.waitForTimeout(550);
    const hero = p.locator('.ml-hero:visible').first();
    const h1 = ((await hero.locator('h1').textContent()) || '').trim(), k = ((await hero.locator('.top-label').textContent()) || '').trim(), nums = ((await hero.locator('.ml-kpis').count() ? await hero.locator('.ml-kpis').textContent() : '') || '').replace(/\s+/g, '');
    ok(`${label} · ${key}: portada "${title}" (${kick})`, (await p.locator('.ml-hero:visible').count()) === 1 && h1 === title && k === kick, `${h1} / ${k}`);
    if (kpis.length) ok(`${label} · ${key}: números ${kpis.join(', ')}`, kpis.every(x => nums.includes(x.replace(/\s+/g, ''))), nums);
    ok(`${label} · ${key}: sin scroll horizontal`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    if (label === 'escritorio' && (await hero.locator('.pg-ico').count())) {
      const g = await p.evaluate(() => { const h = document.querySelector('.ml-hero:not([hidden])') && [...document.querySelectorAll('.ml-hero')].find(x => x.offsetParent); const i = h.querySelector('.pg-ico').getBoundingClientRect(), t = h.querySelector('h1').getBoundingClientRect(), r = h.getBoundingClientRect(); return { gap: t.left - i.right, iconLeft: i.left - r.left, h: r.height }; });
      ok(`escritorio · ${key}: el ícono está a la izquierda, pegado al texto y la portada es baja`, g.gap >= 0 && g.gap < 60 && g.iconLeft < 60 && g.h < (key === 'comp' ? 320 : 270), JSON.stringify(g));
    }
    if (label === 'escritorio') await hero.screenshot({ path: path.join(root, 'tests', `portada-${key}.png`) });
  }
  ok(`${label}: ninguna pantalla dio errores de JavaScript`, errs.length === 0, errs.join(' | '));
  await p.close();
}
await browser.close();
