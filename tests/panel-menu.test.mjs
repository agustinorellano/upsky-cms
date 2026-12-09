// Prueba del menú simplificado: grupos cerrados al empezar, secciones parecidas reunidas en pestañas (Editor + Preguntas, Avisos + Popup + Suscriptores,
// Links y QR + Resultados) y menú que se puede esconder. Con una base simulada. Ejecutar: node tests/panel-menu.test.mjs   (usa el Playwright instalado)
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
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: false }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [],
  items: [{ id: 'q1', section: 'faq', position: 0, active: true, created_at: '2026-12-01', data: { pregunta: '¿Hola?', respuesta: 'Sí', donde: 'inicio' } }] }, rpc: { links_stats: [], campaign_results: { days: 30, total: { visits: 0, acted: 0, wa: 0, cart: 0 }, with_campaign: { visits: 0, acted: 0 }, prev: {}, campaigns: [], channels: [], daily: [] } } });

const browser = await chromium.launch();
async function open(vp) {
  const ctx = await browser.newContext({ viewport: vp });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mkCfg()) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(600);
  return { p, errs, ctx };
}
const click = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
const navTxt = p => p.locator('#nav .admin-nav').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ').trim()));
const grp = (p, id) => p.locator(`#nav [data-g=${id}]`).getAttribute('aria-expanded');

{
  const v = await open({ width: 1360, height: 900 }); const p = v.p;
  ok('al empezar solo "Contenido" está abierto; Marketing y Análisis, cerrados', (await grp(p, 'contenido')) === 'true' && (await grp(p, 'marketing')) === 'false' && (await grp(p, 'analisis')) === 'false');
  ok('Contenido tiene 5 entradas (antes 7)', (await p.locator('#ng-contenido .admin-nav').count()) === 5, (await p.locator('#ng-contenido .admin-nav').allInnerTexts()).join('|'));
  ok('Marketing tiene 5 entradas (antes 8, con Piezas para redes y Competencia)', (await p.locator('#ng-marketing .admin-nav').count()) === 5, (await p.locator('#ng-marketing .admin-nav').allInnerTexts()).join('|'));
  const t = (await navTxt(p)).join(' | ');
  ok('no hay entradas sueltas de Fotos, Preguntas, Popup, Suscriptores ni Resultados', !/Fotos del sitio|Preguntas frecuentes|Popup de newsletter|Suscriptores|Resultados de campañas|Aviso del sitio/.test(t), t);
  // Editor + Preguntas frecuentes
  await click(p, '#nav [data-view=editor]'); await p.waitForTimeout(500);
  ok('Editor del sitio muestra las pestañas Editor visual, Fotos del sitio y Preguntas frecuentes', (await p.locator('#hubtabs button').allInnerTexts()).join('|') === 'Editor visual|Fotos del sitio|Preguntas frecuentes' && !(await p.locator('#hubtabs').isHidden()));
  await p.locator('#hubtabs [data-view=faq]').click(); await p.waitForTimeout(400);
  ok('la pestaña de preguntas muestra la lista, y "Editor del sitio" sigue marcado en el menú', (await p.locator('.admin-row .rt').count()) === 1 && (await p.locator('#nav [data-nk=editor]').getAttribute('aria-current')) === 'page' && (await p.locator('#hubtabs [data-view=faq]').getAttribute('aria-pressed')) === 'true');
  await p.locator('#hubtabs [data-view=sitio]').click(); await p.waitForTimeout(400);
  ok('la pestaña Fotos del sitio abre sus fotos y "Editor del sitio" sigue marcado en el menú', /Fotos y videos del sitio/.test(await p.locator('#view-title').innerText()) && (await p.locator('#nav [data-nk=editor]').getAttribute('aria-current')) === 'page');
  await click(p, '#nav [data-view=inicio]'); await p.waitForTimeout(300);
  ok('en Inicio no hay pestañas', await p.locator('#hubtabs').isHidden());
  // Marketing: se abre al entrar a una de sus secciones
  await click(p, '#nav [data-g=marketing]'); await p.waitForTimeout(200);
  ok('Marketing se abre al tocarlo', (await grp(p, 'marketing')) === 'true');
  await click(p, '#nav [data-view=aviso]'); await p.waitForTimeout(400);
  ok('Avisos y newsletter: pestañas Aviso, Popup, Suscriptores y Notificaciones', (await p.locator('#hubtabs button').allInnerTexts()).join('|') === 'Aviso del sitio|Popup de newsletter|Suscriptores|Notificaciones');
  await p.locator('#hubtabs [data-view=news]').click(); await p.waitForTimeout(400);
  ok('la pestaña Suscriptores abre la lista', await p.locator('#newsview').isVisible());
  await p.locator('#hubtabs [data-view=popup]').click(); await p.waitForTimeout(400);
  ok('la pestaña Popup abre el popup', /Popup de newsletter/.test(await p.locator('#view-title').innerText()));
  await click(p, '#nav [data-view=links]'); await p.waitForTimeout(500);
  ok('Links y QR: pestañas "Crear links y QR" y "Resultados de campañas"', (await p.locator('#hubtabs button').allInnerTexts()).join('|') === 'Crear links y QR|Resultados de campañas');
  await p.locator('#hubtabs [data-view=camp]').click(); await p.waitForTimeout(400);
  ok('la pestaña de resultados abre la vista de campañas', await p.locator('#campview').isVisible());
  // Esconder el menú
  ok('el botón "Esconder el menú" está a la vista', await p.locator('#nav-hide').isVisible() && await p.locator('#nav-show').isHidden());
  await p.locator('#nav-hide').click(); await p.waitForTimeout(250);
  ok('al esconderlo, desaparece el menú y el contenido ocupa todo el ancho', await p.locator('.admin-sidebar').isHidden() && (await p.locator('#main-content').boundingBox()).width > 1200);
  ok('aparece el botón de las tres rayas para volver a mostrarlo, con su nombre', await p.locator('#nav-show').isVisible() && (await p.locator('#nav-show').getAttribute('aria-label')) === 'Mostrar el menú' && (await p.locator('#nav-show').getAttribute('aria-expanded')) === 'false');
  await p.reload(); await p.waitForSelector('#app:not([hidden])'); await p.waitForTimeout(500);
  ok('al volver a entrar sigue escondido (se recuerda)', await p.locator('.admin-sidebar').isHidden() && await p.locator('#nav-show').isVisible());
  await p.locator('#nav-show').click(); await p.waitForTimeout(250);
  ok('se vuelve a mostrar y se recuerda', await p.locator('.admin-sidebar').isVisible() && await p.locator('#nav-show').isHidden() && (await p.evaluate(() => localStorage.getItem('upsky-cms-nav-off'))) === '0');
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#app', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad: sin problemas', !a.length, a.join(' ')); }
  ok('sin errores de JS', !v.errs.length, v.errs.join('|')); await v.ctx.close();
}
// Celular: no hay botones de esconder; la barra de abajo manda y las pestañas funcionan
{
  const v = await open({ width: 390, height: 844 }); const p = v.p;
  ok('celular: no hay botón de esconder el menú', await p.locator('#nav-hide').isHidden() && await p.locator('#nav-show').isHidden());
  await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250);
  const labels = (await p.locator('#more-sheet .mg button').allTextContents()).map(x => x.trim().replace(/\s+/g, ' '));
  ok('celular: "Más" tiene las entradas agrupadas', labels.some(x => x.startsWith('Avisos y newsletter')) && !labels.some(x => /^Popup de newsletter|^Suscriptores|^Preguntas frecuentes|^Resultados/.test(x)), labels.join(', '));
  await p.locator('#more-sheet [data-view=links]').click(); await p.waitForTimeout(400);
  ok('celular: las pestañas se ven y no se desborda', await p.locator('#hubtabs').isVisible() && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  await v.ctx.close();
}
// Un menú escondido en la compu no afecta al celular
{
  const v = await open({ width: 390, height: 844 }); await v.p.evaluate(() => localStorage.setItem('upsky-cms-nav-off', '1')); await v.p.reload(); await v.p.waitForSelector('#app:not([hidden])'); await v.p.waitForTimeout(400);
  ok('celular: aunque el menú esté escondido en la compu, la barra de abajo funciona', await v.p.locator('#bnav').isVisible() && await v.p.locator('.admin-sidebar').isVisible());
  await v.ctx.close();
}
await browser.close();
