// Prueba de "Competencia en fábrica": el cliente la ve bloqueada (o no la ve) y el soporte la ve completa para trabajarla.
// Ejecutar: node tests/panel-labs.test.mjs   (usa el Playwright instalado)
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
    from: mk, rpc: async (n) => ({ data: (cfg.rpc || {})[n] ?? null, error: null }),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }), remove: async (l) => { (window.__removed = window.__removed || []).push(...l); return {}; } }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) } }) };
})();`;
const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
const mkCfg = (support = false, role = 'admin') => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role, name: 'Yo', is_support: support }], items: [], item_history: [],
  health_checks: [], app_errors: [], marketing_links: [], competitors: [{ id: 'c1', name: 'Rival', is_own: false }], competitor_reports: [], competitor_materials: [], billing_subscriptions: [], billing_payments: [] }, rpc: { links_stats: [] } });
const CONFIG_JS = (mode) => `window.UPSKY_SUPABASE = { url: 'https://stwyjbxmkwgwjwmctpki.supabase.co', anonKey: 'k', adminEmail: 'x@up.com', bucket: 'upsky-images', siteUrl: 'https://www.upsky.com.ar/', brand: { name: 'UP SKY', logo: '' }, support: { whatsapp: '', email: '' }${mode ? `, labs: { competencia: '${mode}' }` : ''} };`;

const browser = await chromium.launch();
async function open(vp, cfg, mode, theme) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = [], reqs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); if (u.pathname === '/supabase-config.js') return r.fulfill({ contentType: 'text/javascript', body: CONFIG_JS(mode) }); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg).replace("window.supabase = { createClient: () => ({", "window.__tables = []; const __from = (t) => { window.__tables.push(t); return null; }; window.supabase = { createClient: () => ({") .replace("from: mk,", "from: (t) => { window.__tables.push(t); return mk(t); },") }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs };
}
const navItems = p => p.locator('#nav .admin-nav').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ').trim().replace(/\s*\d+\+?\s+\d+ avisos? nuevos?$/i, ''))); // sin el globito de avisos
const go = (p, k) => p.evaluate(x => { const e = document.querySelector('#nav [data-view=' + x + ']'); if (e) e.click(); else document.querySelector('[data-view]').click(); }, k);

// ── Cliente, "En fábrica" (lo que viene configurado) ──
let { p, errs } = await open({ width: 1440, height: 1000 }, mkCfg(), 'fabrica');
ok('cliente: en el menú aparece Competencia con la marca "En fábrica"', (await navItems(p)).some(t => /^Competencia\s+En fábrica$/i.test(t)), (await navItems(p)).join(' | '));
await go(p, 'comp'); await p.waitForTimeout(400);
let t = await p.locator('#compview').innerText();
ok('cliente: la pantalla explica que está en fábrica y lo que va a hacer', /En fábrica/i.test(t) && /Lo que viene/.test(t) && /hasta 5 competidores/.test(t) && /te avisamos/.test(t));
ok('cliente: no hay botones para cargar competidores ni generar análisis', (await p.locator('#compview button').count()) === 0 && !/Generar análisis|Agregar competidor/.test(t));
ok('cliente: no se consultan los datos de competencia', !(await p.evaluate(() => window.__tables.filter(x => /compet/.test(x)))).length, JSON.stringify(await p.evaluate(() => window.__tables)));
ok('cliente: no se ve la nota de "área de pruebas"', !/Área de pruebas/.test(t));
await p.evaluate(() => document.querySelector('#nav [data-view=inicio]').click()); await p.waitForTimeout(200);
await p.click('#um-btn'); await p.click('[data-um=help]'); await p.waitForTimeout(500);
const help = await p.locator('#helpview').innerText();
ok('cliente: la ayuda no incluye pasos de competencia', !/competencia/i.test(help));
await p.click('#um-btn'); await p.click('[data-um=plan]'); await p.waitForTimeout(700);
const plan = await p.locator('#plan').innerText();
ok('cliente: "Mi plan" dice "próximamente" en el análisis de competencia', /Análisis de competencia con IA \(próximamente\)/.test(plan) && !/2 por mes/.test(plan));
ok('cliente: sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Cliente, "oculto" ──
({ p, errs } = await open({ width: 1440, height: 1000 }, mkCfg(), 'oculto'));
ok('oculto: Competencia no está en el menú', !(await navItems(p)).some(x => /Competencia/.test(x)));
await p.evaluate(() => document.querySelector('#nav [data-view=inicio]').click());
ok('oculto: no hay nada de competencia en el Inicio (primeros pasos)', !/competencia/i.test(await p.locator('#home').innerText()));
await p.click('#um-btn'); await p.click('[data-um=plan]'); await p.waitForTimeout(700);
ok('oculto: "Mi plan" no menciona competencia', !/competencia/i.test(await p.locator('#plan').innerText()));
ok('oculto: sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Soporte: ve todo y trabaja ahí ──
({ p, errs } = await open({ width: 1440, height: 1000 }, mkCfg(true), 'fabrica'));
ok('soporte: Competencia aparece con la marca "En pruebas"', (await navItems(p)).some(t => /^Competencia\s+En pruebas$/i.test(t)), (await navItems(p)).join(' | '));
await go(p, 'comp'); await p.waitForTimeout(600);
t = await p.locator('#compview').innerText();
ok('soporte: ve la función completa (agregar competidor y generar análisis)', /Agregar competidor/.test(t) && /Generar análisis/.test(t));
ok('soporte: ve la nota del área de pruebas y cómo abrirla a todos', /Área de pruebas \(solo soporte\)/.test(t) && /competencia: 'activo'/.test(t) && /bloqueada/.test(t));
ok('soporte: se cargan los datos de competencia', (await p.evaluate(() => window.__tables.filter(x => /compet/.test(x)))).length > 0);
ok('soporte: sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Activo (sin configurar): igual que siempre para todos ──
({ p, errs } = await open({ width: 1440, height: 1000 }, mkCfg(), null));
ok('activo: Competencia sin marca y con la función completa', (await navItems(p)).some(t => /^Competencia$/.test(t)));
await go(p, 'comp'); await p.waitForTimeout(600);
t = await p.locator('#compview').innerText();
ok('activo: se ve completa y sin nota de pruebas', /Agregar competidor/.test(t) && !/Área de pruebas/.test(t) && !/En fábrica/.test(t));
await p.close();

// ── Celular: la hoja "Más" también muestra la marca ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg(), 'fabrica'));
await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250);
const more = (await p.locator('#more-sheet [data-view=comp]').innerText()).replace(/\s+/g, ' ');
ok('celular: en "Más", Competencia lleva la marca "En fábrica"', /Competencia En fábrica/i.test(more), more);
await p.locator('#more-sheet [data-view=comp]').click(); await p.waitForTimeout(400);
ok('celular: la pantalla en fábrica cabe sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && /En fábrica/i.test(await p.locator('#compview').innerText()));
await p.close();

// ── Accesibilidad ──
if (AXE) for (const theme of ['light', 'dark']) {
  ({ p } = await open({ width: 1440, height: 1000 }, mkCfg(), 'fabrica', theme)); await go(p, 'comp'); await p.waitForTimeout(400);
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document.body, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 60)));
  ok(`axe · Competencia en fábrica y menú (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await p.close();
}
await browser.close();
