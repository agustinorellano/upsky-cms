// Prueba de "Duplicar" y "Deshacer" (eliminar y ocultar) con una base simulada que guarda los cambios.
// Ejecutar: node tests/panel-duplicar.test.mjs   (usa el Playwright instalado)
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
      if (k === 'order') return (c) => { st.order.push(c); return b; };
      if (k === 'select') return (c, o) => { st.opts = o; return b; };
      return () => b; } }); return b; };
  const match = (st, r) => Object.entries(st.filters).every(([k, v]) => r[k] === v);
  function run(st, one) {
    const rows = db[st.table] || (db[st.table] = []);
    if (st.op === 'insert') { const r = { id: 'n' + (++seq), created_at: new Date().toISOString(), position: 0, ...st.payload }; rows.push(r); return { data: one ? r : [r], error: null }; }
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
const item = (id, section, active, position, data) => ({ id, section, active, position, created_at: '2026-11-01', data });
const mkCfg = () => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Cliente', is_support: false }],
  items: [item('p0', 'productos', true, 0, { nombre: 'Pack x12', tipo: 'Pack', precio: 17000 }), item('p1', 'productos', true, 1, { nombre: 'Vaso', tipo: 'Vaso', precio: 3000 }),
          item('c1', 'comunidad', true, 0, { titulo: 'Clip', video: 'https://x.supabase.co/storage/v1/object/public/upsky-videos/a.mp4', usuario: '@a' }),
          item('e1', 'eventos', true, 0, { nombre: 'Noche UP SKY', fecha: '2026-12-20' })],
  item_history: [], health_checks: ['sitio', 'panel', 'base', 'contenido', 'archivos'].map(t => ({ target: t, ok: true, ms: 100, checked_at: ago(1) })), app_errors: [], marketing_links: [] }, rpc: { links_stats: [] } });

const browser = await chromium.launch();
async function open(vp, cfg) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs };
}
const nav = (k) => p => p.evaluate(x => ((q, b, h) => b ? b.click() : h && (q('#nav [data-view=' + h + ']').click(), (q('#hubtabs [data-view=' + x + ']') || { click() {} }).click()))(s => document.querySelector(s), document.querySelector(`#nav [data-view=${x}]`), { popup: 'aviso', news: 'aviso', camp: 'links', faq: 'editor', sitio: 'editor', cupones: 'promos' }[x]), k);
const names = p => p.locator('.admin-row .rt').allTextContents();
const dbItems = (p, sec) => p.evaluate(s => window.__db.items.filter(i => i.section === s).sort((a, b) => a.position - b.position).map(i => ({ id: i.id, n: i.data.nombre || i.data.titulo, a: i.active, pos: i.position })), sec);

// ── Duplicar ──
let { p, errs } = await open({ width: 1440, height: 900 }, mkCfg());
await nav('productos')(p); await p.waitForTimeout(300);
await p.click('[data-a=more][data-id=p0]');
ok('Duplicar aparece en el menú ⋯ de Catálogo', (await p.locator('.rowmenu:visible [data-a=dup]').count()) === 1 && /Duplicar/.test(await p.locator('.rowmenu:visible [data-a=dup]').textContent()));
await p.click('.rowmenu:visible [data-a=dup]'); await p.waitForTimeout(400);
ok('crea "Pack x12 (copia)" justo debajo del original', (await names(p)).join('|') === 'Pack x12|Pack x12 (copia)|Vaso', (await names(p)).join('|'));
const rows = await dbItems(p, 'productos');
ok('la copia queda oculta y con las posiciones renumeradas sin repetir', rows.find(r => r.n === 'Pack x12 (copia)').a === false && new Set(rows.map(r => r.pos)).size === rows.length && rows.every(r => r.id !== 'p0' || r.a), JSON.stringify(rows));
ok('copia: conserva el precio y el tipo del original', await p.evaluate(() => { const c = window.__db.items.find(i => i.data.nombre === 'Pack x12 (copia)'); return c.data.precio === 17000 && c.data.tipo === 'Pack'; }));
ok('el aviso dice que la copia está oculta y ofrece "Editar"', /Copia creada \(oculta/.test(await p.locator('#toast').textContent()) && (await p.locator('#toast button').textContent()) === 'Editar');
await p.click('#toast button'); await p.waitForTimeout(400);
ok('"Editar" abre la copia', (await p.locator('#dialog-title').textContent()).includes('Pack x12 (copia)') && await p.locator('#item-dialog').evaluate(d => d.open));
await p.click('#cancel-dialog'); await p.waitForTimeout(200);
await nav('eventos')(p); await p.waitForTimeout(300); await p.click('[data-a=more][data-id=e1]'); await p.click('.rowmenu:visible [data-a=dup]'); await p.waitForTimeout(400);
ok('también duplica Eventos', (await names(p)).includes('Noche UP SKY (copia)'));
await nav('comunidad')(p); await p.waitForTimeout(300); await p.click('[data-a=more][data-id=c1]');
ok('Comunidad (videos) no ofrece Duplicar', (await p.locator('.rowmenu:visible [data-a=dup]').count()) === 0);
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Deshacer eliminar ──
({ p, errs } = await open({ width: 1440, height: 900 }, mkCfg()));
await nav('productos')(p); await p.waitForTimeout(300);
await p.click('[data-a=more][data-id=p1]'); await p.click('.rowmenu:visible [data-a=delete]'); await p.click('#confirm-delete'); await p.waitForTimeout(400);
ok('eliminar: el elemento desaparece y el aviso ofrece "Deshacer"', (await names(p)).join('|') === 'Pack x12' && (await p.locator('#toast button').textContent()) === 'Deshacer');
await p.click('#toast button'); await p.waitForTimeout(500);
ok('Deshacer: vuelve el mismo elemento (mismo id, mismos datos y lugar)', (await names(p)).join('|') === 'Pack x12|Vaso' && JSON.stringify((await dbItems(p, 'productos')).find(r => r.n === 'Vaso')) === JSON.stringify({ id: 'p1', n: 'Vaso', a: true, pos: 1 }), JSON.stringify(await dbItems(p, 'productos')));
ok('Deshacer: avisa "Elemento restaurado"', /restaurado/.test(await p.locator('#toast').textContent()));

// ── Deshacer ocultar ──
await p.click('[data-a=toggle][data-id=p0]'); await p.waitForTimeout(300);
ok('ocultar: pasa a Oculto y el aviso ofrece "Deshacer"', (await dbItems(p, 'productos')).find(r => r.id === 'p0').a === false && (await p.locator('#toast button').textContent()) === 'Deshacer');
await p.click('#toast button'); await p.waitForTimeout(300);
ok('Deshacer ocultar: vuelve a estar visible, en la base y en pantalla', (await dbItems(p, 'productos')).find(r => r.id === 'p0').a === true && /Visible/.test(await p.locator('.admin-row').first().locator('.status').textContent()));
ok('un aviso común (sin acción) no tiene botón', await (async () => { await p.click('[data-a=toggle][data-id=p0]'); await p.click('#toast button'); await p.waitForTimeout(250); return (await p.locator('#toast button').count()) === 0; })());

// ── Videos: se borran recién al vencer el plazo, y no si se deshace ──
await nav('comunidad')(p); await p.waitForTimeout(300);
await p.click('[data-a=more][data-id=c1]'); await p.click('.rowmenu:visible [data-a=delete]'); await p.click('#confirm-delete'); await p.waitForTimeout(400);
ok('eliminar un video: el archivo todavía no se borra mientras se puede deshacer', (await p.evaluate(() => (window.__removed || []).length)) === 0);
await p.click('#toast button'); await p.waitForTimeout(500);
ok('deshacer un video: vuelve y el archivo nunca se borra', (await names(p)).join('|') === 'Clip' && (await p.evaluate(() => (window.__removed || []).length)) === 0);
await p.click('[data-a=more][data-id=c1]'); await p.click('.rowmenu:visible [data-a=delete]'); await p.click('#confirm-delete'); await p.waitForTimeout(8400);
ok('eliminar un video y dejar vencer el plazo: ahí recién se borra el archivo', (await p.evaluate(() => (window.__removed || []).length)) >= 1 && (await p.locator('#toast').isHidden()));
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Celular: el aviso con botón queda sobre la barra inferior y se puede tocar ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg()));
await p.evaluate(() => document.querySelector('#nav [data-view=productos]').click()); await p.waitForTimeout(300);
await p.click('[data-a=more][data-id=p0]'); await p.click('.rowmenu:visible [data-a=dup]'); await p.waitForTimeout(400);
const g = await p.evaluate(() => { const t = document.querySelector('#toast').getBoundingClientRect(), b = document.querySelector('#bnav').getBoundingClientRect(), x = document.querySelector('#toast button').getBoundingClientRect(); return { above: t.bottom <= b.top + 1, inside: t.left >= 0 && t.right <= innerWidth, btnH: x.height }; });
ok('celular: el aviso queda sobre la barra inferior y dentro de la pantalla', g.above && g.inside, JSON.stringify(g));
ok('sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await p.close();
await browser.close();
