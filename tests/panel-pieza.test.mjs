// Prueba de "Así se ve en el sitio": en Popup, Aviso y Promociones la vista previa es la web real con la pieza puesta (en un marco), no una maqueta.
// El panel le manda a la web lo que se está escribiendo (aunque no esté guardado). Con una base simulada y una web de mentira. Ejecutar: node tests/panel-pieza.test.mjs   (usa el Playwright instalado)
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


const POPUP = { slot: 'popup', nombre: 'Popup de newsletter', titulo: 'Sumate', bajada: 'Novedades', boton: 'Quiero', consentimiento: 'Ok', exito: 'Listo', aparece: 'ambos', segundos: 8, repetir_dias: 14, imagen_1: 'assets/popup-newsletter.jpg' };
const AVISO = { slot: 'aviso', nombre: 'Aviso del sitio', texto: 'Envíos gratis', boton_texto: 'Ver', destino: 'catalogo' };
const mkCfg = () => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: false }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [],
  items: [{ id: 'pp', section: 'popup', position: 0, active: false, created_at: '2026-12-01', data: POPUP }, { id: 'av', section: 'aviso', position: 0, active: true, created_at: '2026-12-01', data: AVISO },
    { id: 'pk', section: 'productos', position: 0, active: true, created_at: '2026-12-01', data: { tipo: 'Pack', nombre: 'Pack', precio: 1000 } },
    { id: 'pr', section: 'promos', position: 0, active: true, created_at: '2026-12-01', data: { nombre: 'Verano', texto: 'Hola', descuento: 15 } }] }, rpc: { links_stats: [] } });

const browser = await chromium.launch();
async function open(vp, theme) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mkCfg()) }));
  // La "web": avisa que está lista y se queda con lo que le manden desde el panel
  await p.route('https://www.upsky.com.ar/**', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="background:#222"><script>window.got = []; addEventListener('message', e => window.got.push(e.data)); parent.postMessage({ t: 'ready', page: 'x' }, '*');</script>web</body>` }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(600);
  return { p, errs };
}
const go = (p, k) => p.evaluate(x => ((q, b, h) => b ? b.click() : h && (q('#nav [data-view=' + h + ']').click(), (q('#hubtabs [data-view=' + x + ']') || { click() {} }).click()))(s => document.querySelector(s), document.querySelector(`#nav [data-view=${x}]`), { popup: 'aviso', news: 'aviso', camp: 'links', faq: 'editor', sitio: 'editor', cupones: 'promos' }[x]), k);
const web = p => p.frames().find(f => f.url().startsWith('https://www.upsky.com.ar'));
const got = async p => { await p.waitForTimeout(300); const f = web(p); return f ? f.evaluate(() => window.got) : []; };

{
  const v = await open({ width: 1360, height: 900 }); const p = v.p;
  await go(p, 'popup'); await p.waitForTimeout(300);
  ok('en Popup el botón dice "Ver cómo queda en el sitio"', (await p.locator('#tool-preview-l').textContent()) === 'Ver cómo queda en el sitio');
  await p.locator('.tool-btn[data-open-preview]').click(); await p.waitForSelector('#pp-dialog[open] iframe');
  ok('abre "Así se ve el popup en el sitio" y no la maqueta del sitio', (await p.locator('#pp-title').textContent()) === 'Así se ve el popup en el sitio' && !(await p.locator('#preview-dialog').evaluate(d => d.open)));
  const src = await p.locator('#pp-frame').getAttribute('src');
  ok('carga la web real en modo vista previa de piezas (inicio)', src === 'https://www.upsky.com.ar/index.html?editor=1&pv=1', src);
  let m = await got(p); const pv = m.find(x => x.t === 'pv');
  ok('le manda a la web el popup guardado, aunque esté apagado', pv && pv.kind === 'popup' && pv.data.titulo === 'Sumate' && pv.data.imagen_1 === 'assets/popup-newsletter.jpg', JSON.stringify(m).slice(0, 160));
  ok('no muestra el cartel de error cuando la web responde', await p.locator('#pp-fail').isHidden());
  await p.locator('[data-ppdev="mobile"]').click(); await p.waitForSelector('.sv-phone #pp-frame');
  ok('en móvil lo muestra dentro del celular', (await p.locator('.sv-phone #pp-frame').count()) === 1 && (await p.locator('[data-ppdev=mobile]').getAttribute('aria-pressed')) === 'true' && (await got(p)).some(x => x.t === 'pv'));
  await p.locator('#pp-close').click(); await p.waitForTimeout(200); ok('se cierra y no deja el marco abierto', (await p.locator('#pp-frame').count()) === 0);
  await p.locator('.admin-row [data-a=edit]').first().click(); await p.waitForSelector('#item-dialog[open]');
  ok('el formulario tiene el botón "Ver cómo queda en el sitio"', await p.locator('#pp-open').isVisible());
  await p.locator('#item-form [name=titulo]').fill('Título sin guardar'); await p.locator('#pp-open').click(); await p.waitForSelector('#pp-dialog[open] iframe');
  m = await got(p); ok('manda lo que se está escribiendo (sin guardar)', m.find(x => x.t === 'pv' && x.data.titulo === 'Título sin guardar') !== undefined);
  ok('y lo guardado no cambió', (await p.evaluate(() => window.__db.items.find(i => i.id === 'pp').data.titulo)) === 'Sumate');
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#pp-dialog', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad del diálogo: sin problemas', !a.length, a.join(' ')); }
  await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await go(p, 'aviso'); await p.waitForTimeout(300);
  await p.locator('.tool-btn[data-open-preview]').click(); await p.waitForSelector('#pp-dialog[open] iframe');
  m = await got(p); ok('Aviso: abre la web y le manda el aviso', (await p.locator('#pp-title').textContent()) === 'Así se ve el aviso en el sitio' && m.some(x => x.t === 'pv' && x.kind === 'aviso' && x.data.texto === 'Envíos gratis'));
  await p.evaluate(() => document.querySelector('#pp-dialog').close());
  await go(p, 'promos'); await p.waitForTimeout(300);
  await p.locator('.tool-btn[data-open-preview]').click(); await p.waitForSelector('#pp-dialog[open] iframe');
  { const g = await got(p), sr = await p.locator('#pp-frame').getAttribute('src'); ok('Promociones: abre el catálogo real con la promo', sr.includes('/catalogo.html?editor=1&pv=1') && g.some(x => x.t === 'pv' && x.kind === 'promo' && x.data.descuento === 15), sr + ' ' + JSON.stringify(g).slice(0, 200)); }
  await p.evaluate(() => document.querySelector('#pp-dialog').close());
  await go(p, 'eventos'); await p.waitForTimeout(300);
  ok('en Eventos el botón sigue diciendo "Vista previa del sitio"', (await p.locator('#tool-preview-l').textContent()) === 'Vista previa del sitio');
  await p.locator('.tool-btn[data-open-preview]').click(); await p.waitForTimeout(200);
  ok('y abre la vista previa del sitio de siempre', await p.locator('#preview-dialog').evaluate(d => d.open) && !(await p.locator('#pp-dialog').evaluate(d => d.open)));
  ok('sin errores de JS', !v.errs.length, v.errs.join('|')); await p.context().close();
}
{
  const v = await open({ width: 1360, height: 900 }); const p = v.p;
  await p.route('https://www.upsky.com.ar/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body>sin función</body>' }));
  await go(p, 'popup'); await p.waitForTimeout(300); await p.locator('.tool-btn[data-open-preview]').click(); await p.waitForSelector('#pp-dialog[open] iframe');
  await p.waitForTimeout(9500);
  ok('si la web no tiene la función, avisa que hay que publicar su última versión', await p.locator('#pp-fail').isVisible() && /última versión/.test(await p.locator('#pp-fail').innerText()));
  await p.context().close();
}
await browser.close();
