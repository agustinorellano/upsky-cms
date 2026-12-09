// Prueba de las Preguntas frecuentes como lista editable (agregar, editar, ordenar, duplicar, ocultar), con una base simulada.
// Ejecutar: node tests/panel-faq.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('AVISO axe-core no está instalado: se omite'); }
const MIG = fs.readFileSync(path.join(root, 'migrations/020_preguntas_frecuentes.sql'), 'utf8');
// Las filas de partida son las mismas que carga la migración
const seed = [...MIG.matchAll(/\((\d+), \$j\$(.*?)\$j\$\)/g)].map(m => ({ id: 'q' + m[1], section: 'faq', position: +m[1], active: true, created_at: '2026-12-01', data: JSON.parse(m[2]) }));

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
const mkCfg = (role = 'admin') => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role, name: 'Yo', is_support: false }], items: JSON.parse(JSON.stringify(seed)), item_history: [],
  health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [] }, rpc: { links_stats: [] } });
const browser = await chromium.launch();
async function open(vp, cfg, theme) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs };
}
const nav = (k) => p => p.evaluate(x => ((q, b, h) => b ? b.click() : h && (q('#nav [data-view=' + h + ']').click(), (q('#hubtabs [data-view=' + x + ']') || { click() {} }).click()))(s => document.querySelector(s), document.querySelector(`#nav [data-view=${x}]`), { popup: 'aviso', news: 'aviso', camp: 'links', faq: 'editor', sitio: 'editor', cupones: 'promos' }[x]), k);
const faqs = p => p.evaluate(() => window.__db.items.filter(i => i.section === 'faq').sort((a, b) => a.position - b.position).map(i => ({ id: i.id, q: i.data.pregunta, d: i.data.donde, a: i.active, pos: i.position })));
const names = p => p.locator('.admin-row .rt').allTextContents();

let { p, errs } = await open({ width: 1440, height: 1500 }, mkCfg());
const items = await p.locator('#nav .admin-nav').allInnerTexts();
ok('menú: las preguntas se editan desde "Editor del sitio" (ya no hay entrada propia ni "Textos del sitio")', items.some(t => /^Editor del sitio/.test(t)) && !items.some(t => /Preguntas frecuentes/.test(t)) && !items.some(t => /Textos del sitio/.test(t)), items.slice(0, 8).join(' | '));
await nav('faq')(p); await p.waitForTimeout(400);
ok('lista: las 10 preguntas de la web, con dónde se muestran', (await names(p)).length === 10 && (await p.locator('.admin-row .meta').allTextContents()).filter(t => /Inicio/.test(t)).length === 6 && (await p.locator('.admin-row .meta').allTextContents()).filter(t => /producto/.test(t)).length === 4);
ok('lista: se puede ordenar, duplicar, ocultar, eliminar y seleccionar en lote como el resto', (await p.locator('[data-drag]').count()) === 10 && (await p.locator('.more-btn').count()) === 10 && (await p.locator('[data-sel]').count()) === 10 && await p.locator('#new-item').isVisible());
ok('no figuran como contenido en el Inicio', await (async () => { await nav('inicio')(p); await p.waitForTimeout(300); const t = await p.locator('#home').innerText(); await nav('faq')(p); await p.waitForTimeout(300); return !/Tiene alcohol/.test(t); })());

// ── Editar una pregunta ──
await p.locator('.admin-row .rt', { hasText: '¿Tiene alcohol?' }).click(); await p.waitForTimeout(400);
ok('formulario: pregunta, dónde se muestra y respuesta, con la explicación del orden y el formato', (await p.inputValue('[name=pregunta]')) === '¿Tiene alcohol?' && (await p.inputValue('[name=donde]')) === 'inicio' && (await p.inputValue('[name=respuesta]')).startsWith('No. UP SKY') && /orden de esta lista es el orden en la web/.test(await p.locator('#item-dialog').innerText()));
ok('formulario: tiene "Programar publicación"', (await p.locator('details.more summary', { hasText: 'Programar publicación' }).count()) === 1);
await p.fill('[name=respuesta]', 'No. Es analcohólica.\n\nMirá el [catálogo](catalogo.html).'); await p.click('#save-btn'); await p.waitForTimeout(500);
let r = (await p.evaluate(() => window.__db.items.find(i => i.id === 'q0'))).data;
ok('guardar: cambia la respuesta y conserva la pregunta y dónde se muestra', r.respuesta.includes('[catálogo](catalogo.html)') && r.pregunta === '¿Tiene alcohol?' && r.donde === 'inicio');

// ── Agregar una nueva ──
await p.click('#new-item'); await p.waitForTimeout(400);
await p.click('#save-btn'); await p.waitForTimeout(300);
ok('agregar: pregunta y respuesta son obligatorias', (await faqs(p)).length === 10 && await p.locator('#item-dialog').evaluate(d => d.open));
await p.fill('[name=pregunta]', '¿Hacen envíos?'); await p.selectOption('[name=donde]', 'producto'); await p.fill('[name=respuesta]', 'Sí, a todo el país.'); await p.click('#save-btn'); await p.waitForTimeout(600);
const all = await faqs(p), nueva = all[all.length - 1];
ok('agregar: la nueva queda al final de la lista, para la página del producto', all.length === 11 && nueva.q === '¿Hacen envíos?' && nueva.d === 'producto' && nueva.a === true);

// ── Duplicar, ocultar y ordenar ──
await p.click('[data-a=more][data-id=q2]'); await p.click('.rowmenu:visible [data-a=dup]'); await p.waitForTimeout(500);
ok('duplicar: la copia queda oculta, debajo de la original', (await names(p))[3] === '¿Tiene colorante? (copia)' && (await faqs(p)).find(x => x.q === '¿Tiene colorante? (copia)').a === false);
await p.click('[data-a=toggle][data-id=q1]'); await p.waitForTimeout(400);
ok('ocultar: la pregunta queda oculta y se puede deshacer', !(await faqs(p)).find(x => x.id === 'q1').a && (await p.locator('#toast button').innerText()) === 'Deshacer');
await p.click('#toast button'); await p.waitForTimeout(400);
ok('deshacer: vuelve a estar visible', (await faqs(p)).find(x => x.id === 'q1').a === true);
await p.click('[data-a=down][data-id=q0]'); await p.waitForTimeout(500);
ok('ordenar: el nuevo orden se guarda (es el orden de la web)', (await names(p))[0] === '¿Qué diferencias hay en tomar un café y UP SKY?' && (await faqs(p))[0].id === 'q1');
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.context().close();

// ── Editor: tocar una pregunta ya no se abre acá, ver panel-editor.test.mjs ──
// ── Celular ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg()));
await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250);
ok('celular: "Más" ofrece el Editor del sitio y no una entrada de preguntas', (await p.locator('#more-sheet .mg button').allTextContents()).some(x => x.trim().startsWith('Editor del sitio')) && !(await p.locator('#more-sheet .mg button').allTextContents()).some(x => x.trim().startsWith('Preguntas frecuentes')));
await p.locator('#more-sheet [data-view=editor]').click(); await p.waitForTimeout(400); await p.locator('#hubtabs [data-view=faq]').click(); await p.waitForTimeout(400);
ok('celular: la lista cabe sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await p.context().close();

// ── Accesibilidad ──
if (AXE) for (const theme of ['light', 'dark']) {
  ({ p } = await open({ width: 1440, height: 1100 }, mkCfg(), theme)); await nav('faq')(p); await p.waitForTimeout(300);
  await p.locator('.admin-row .rt').first().click(); await p.waitForTimeout(400);
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document.querySelector('#item-dialog'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 70)));
  ok(`axe · formulario de pregunta (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await p.context().close();
}
await browser.close();
