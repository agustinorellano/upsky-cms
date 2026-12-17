// Prueba de Resultados de campañas: la vista junta los links y QR con las visitas que trajeron (ranking, canales, consejos, comparación).
// Con una base simulada. Ejecutar: node tests/panel-campanas.test.mjs   (usa el Playwright instalado)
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

const links = [
  { id: 'l1', name: 'Verano en Instagram', campaign: 'verano-ig', channel: 'instagram', archived: false },
  { id: 'l2', name: 'QR del evento', campaign: 'qr-evento', channel: 'qr', archived: false },
  { id: 'l3', name: 'Mail de promos', campaign: 'mail-promos', channel: 'newsletter', archived: false },
  { id: 'l4', name: 'Viejo', campaign: 'viejo', channel: 'facebook', archived: true }];
const R30 = { days: 30, since: '2026-11-01', total: { visits: 40, acted: 12, wa: 9, cart: 4 }, with_campaign: { visits: 22, acted: 9 }, prev: { visits: 30, acted: 8, campaign_visits: 10, campaign_acted: 3 },
  campaigns: [{ campaign: 'verano-ig', visits: 14, wa: 6, cart: 3, acted: 8, prev_visits: 5, prev_acted: 2, last: '2026-12-05' }, { campaign: 'qr-evento', visits: 8, wa: 1, cart: 0, acted: 1, prev_visits: 10, prev_acted: 1, last: '2026-12-04' }, { campaign: 'otra-cosa', visits: 0, wa: 0, cart: 0, acted: 0, prev_visits: 3, prev_acted: 0, last: '2026-11-01' }],
  channels: [{ name: 'instagram', visits: 14, acted: 8 }, { name: 'qr', visits: 8, acted: 1 }], daily: [] };
const R7 = { ...R30, days: 7, total: { visits: 5, acted: 1, wa: 1, cart: 0 }, with_campaign: { visits: 3, acted: 1 }, campaigns: [{ campaign: 'verano-ig', visits: 3, wa: 1, cart: 0, acted: 1, prev_visits: 0, prev_acted: 0, last: '2026-12-05' }], channels: [{ name: 'instagram', visits: 3, acted: 1 }] };
const EMPTY = { days: 30, since: '2026-11-01', total: { visits: 0, acted: 0, wa: 0, cart: 0 }, with_campaign: { visits: 0, acted: 0 }, prev: { visits: 0, acted: 0, campaign_visits: 0, campaign_acted: 0 }, campaigns: [], channels: [], daily: [] };
const NOCAMP = { ...EMPTY, total: { visits: 12, acted: 3, wa: 3, cart: 0 } };
const mkCfg = (res, extra = {}) => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: extra.role || 'admin', name: 'Yo', is_support: false }], items: [], item_history: [],
  newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: extra.links ?? links, billing_subscriptions: [], billing_payments: [] }, rpc: { links_stats: [], campaign_results: res } });

const browser = await chromium.launch();
async function open(vp, cfg, theme) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(600);
  return { p, errs };
}
const go = (p, k) => p.evaluate(x => ((q, b, h) => b ? b.click() : h && (q('#nav [data-view=' + h + ']').click(), (q('#hubtabs [data-view=' + x + ']') || { click() {} }).click()))(s => document.querySelector(s), document.querySelector(`#nav [data-view=${x}]`), { popup: 'aviso', news: 'aviso', camp: 'links', faq: 'editor', sitio: 'editor', cupones: 'promos' }[x]), k);
const txt = p => p.locator('#campview').innerText();

// 1) escritorio, con datos
{
  const v = await open({ width: 1360, height: 900 }, mkCfg({ byDays: { 7: R7, 30: R30, 90: R30 } })); const p = v.p;
  const nav = await p.locator('#nav .admin-nav').allInnerTexts().then(a => a.join(' ').replace(/\s+/g, ' '));
  ok('Resultados de campañas es una pestaña de Links y QR (no una entrada más del menú)', /Links y QR/.test(nav) && !/Resultados de campañas/.test(nav), nav.slice(nav.indexOf('Marketing'), nav.indexOf('Marketing') + 200));
  await go(p, 'camp'); await p.waitForSelector('#campview .cr-row:not(.cr-h)'); const t = await txt(p);
  ok('se muestra la vista y no la lista de elementos', await p.locator('#campview').isVisible() && !(await p.locator('#section-view').isVisible()));
  ok('pidió el período de 30 días', (await p.evaluate(() => window.__rpc.filter(x => x[0] === 'campaign_results').map(x => x[1].p_days))).includes(30));
  ok('números de portada: 22 visitas, 41% pidieron o agregaron, mejor campaña', /22\s*visitas de campañas/i.test(t) && /41%\s*pidieron o agregaron/i.test(t) && /Verano en Instagram\s*mejor campaña/i.test(t), t.slice(0, 260));
  ok('usa el nombre del link (no el código) y el canal', t.includes('Verano en Instagram') && t.includes('Instagram') && t.includes('QR del evento') && !/verano-ig/.test(t));
  const rows = await p.locator('#campview .cr-row:not(.cr-h):not(.cr-org)').count();
  ok('una fila por campaña con visitas (la que solo tuvo visitas antes no aparece)', rows === 2, rows);
  const first = await p.locator('#campview .cr-row:not(.cr-h)').first().innerText();
  ok('la primera fila es la de más visitas, con WhatsApp, carrito y %', /Verano en Instagram/.test(first) && /14/.test(first) && /6/.test(first) && /3/.test(first) && /57%/.test(first), first.replace(/\s+/g, ' '));
  ok('tendencia: ▲ 180% la que subió, ▼ 20% la que bajó', /▲ 180%/.test(t) && /▼ 20%/.test(t));
  const org = await p.locator('#campview .cr-org').innerText();
  ok('fila de tráfico sin campaña: 18 visitas y 17%', /Tráfico sin campaña/.test(org) && /18/.test(org) && /17%/.test(org), org.replace(/\s+/g, ' '));
  ok('canales: Instagram 14 y QR impreso 8', /Instagram[\s\S]*14/.test(await p.locator('.sx-bars').innerText()) && /QR impreso/.test(t));
  ok('consejo: la mejor campaña', /Verano en Instagram es la que mejor está funcionando/.test(t), t);
  ok('consejo: el link sin visitas aparece (Mail de promos) y el archivado no', /Mail de promos/.test(t) && !/Viejo/.test(t));
  ok('consejo: comparación con el tráfico sin campaña', /Las visitas de campañas piden más que el resto: 41% contra 17%/.test(t));
  await p.locator('[data-cr-days="7"]').click(); await p.waitForTimeout(300);
  const t7 = await txt(p);
  ok('cambiar a 7 días vuelve a pedir y actualiza', (await p.evaluate(() => window.__rpc.filter(x => x[0] === 'campaign_results').map(x => x[1].p_days))).includes(7) && /3\s*visitas de campañas/i.test(t7) && (await p.locator('[data-cr-days="7"]').getAttribute('aria-pressed')) === 'true');
  ok('en 7 días la campaña nueva se marca como "Nueva"', /Nueva/.test(t7));
  await p.locator('[data-cr="links"]').first().click(); await p.waitForTimeout(300);
  ok('"Ir a Links y QR" abre Links y QR', await p.locator('#linksview').isVisible());
  const btn = p.locator('[data-ml-results]'); ok('Links y QR tiene el botón para ver los resultados', await btn.count() === 1);
  await btn.click(); await p.waitForTimeout(300); ok('el botón abre los resultados', await p.locator('#campview').isVisible());
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#campview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad (claro): sin problemas', !a.length, a.join(' ')); }
  ok('sin errores de JS', !v.errs.length, v.errs.join('|')); await p.context().close();
}
// 2) oscuro
if (AXE) { const v = await open({ width: 1360, height: 900 }, mkCfg({ byDays: { 30: R30 } }), 'dark'); const p = v.p; await go(p, 'camp'); await p.waitForSelector('#campview .cr-row'); await p.addScriptTag({ content: AXE });
  const a = await p.evaluate(async () => (await axe.run('#campview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad (oscuro): sin problemas', !a.length, a.join(' ')); await p.context().close(); }
// 3) celular
{
  const v = await open({ width: 390, height: 800 }, mkCfg({ byDays: { 30: R30 } })); const p = v.p; await go(p, 'camp'); await p.waitForSelector('#campview .cr-row:not(.cr-h)'); await p.waitForTimeout(200);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok('celular: no se desborda hacia el costado', ov <= 1, ov);
  ok('celular: los números llevan su nombre (Visitas, WhatsApp…)', (await p.locator('#campview .cr-row [data-l]').first().evaluate(e => getComputedStyle(e, '::before').content)).includes('Visitas'));
  ok('celular: la fila de encabezado se oculta', !(await p.locator('#campview .cr-h').isVisible()));
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#campview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad (celular): sin problemas', !a.length, a.join(' ')); }
  await p.context().close();
}
// 4) vacíos
{
  let v = await open({ width: 1360, height: 900 }, mkCfg(EMPTY)); await go(v.p, 'camp'); await v.p.waitForSelector('#campview .empty');
  let t = await txt(v.p); ok('sin visitas: mensaje claro y link a Links y QR', /Todavía no hay visitas en este período/.test(t) && (await v.p.locator('#campview .empty [data-cr="links"]').count()) === 1 && !(await v.p.locator('.cr-row').count()));
  ok('sin visitas: la portada muestra guiones', /—\s*mejor campaña/.test(t)); await v.p.context().close();
  v = await open({ width: 1360, height: 900 }, mkCfg(NOCAMP)); await go(v.p, 'camp'); await v.p.waitForSelector('#campview .empty');
  t = await txt(v.p); ok('hay visitas pero ninguna de campañas: lo explica', /12 visitas en este período, pero ninguna llegó desde un link o QR/.test(t)); await v.p.context().close();
  v = await open({ width: 1360, height: 900 }, mkCfg(null)); await go(v.p, 'camp'); await v.p.waitForTimeout(500);
  t = await txt(v.p); ok('si falla la carga: avisa y deja reintentar, sin romper', /No se pudieron cargar los resultados/.test(t) && (await v.p.locator('[data-cr="retry"]').count()) === 1 && !v.errs.length, v.errs.join('|')); await v.p.context().close();
}
// 5) el editor también la ve
{
  const v = await open({ width: 1360, height: 900 }, mkCfg({ byDays: { 30: R30 } }, { role: 'editor' })); await go(v.p, 'camp'); await v.p.waitForSelector('#campview .cr-row');
  ok('un editor también ve los resultados', await v.p.locator('#campview .cr-row').count() > 1); await v.p.context().close();
}
await browser.close();
