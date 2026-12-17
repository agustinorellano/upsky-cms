// Prueba de arrastrar para ordenar y de las acciones en lote (seleccionar, mostrar, ocultar, eliminar y deshacer) con una base simulada que guarda los cambios.
// Ejecutar: node tests/panel-lote.test.mjs   (usa el Playwright instalado)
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
const item = (id, section, active, position, data) => ({ id, section, active, position, created_at: '2026-11-01', data });
const mkCfg = () => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Cliente', is_support: false }],
  items: [item('p0', 'productos', true, 0, { nombre: 'Pack x12', tipo: 'Pack', precio: 17000 }), item('p1', 'productos', true, 1, { nombre: 'Vaso', tipo: 'Vaso', precio: 3000 }), item('p2', 'productos', false, 2, { nombre: 'Remera', tipo: 'Remera', precio: 9000 }), item('p3', 'productos', true, 3, { nombre: 'Pack x6', tipo: 'Pack', precio: 9000 }),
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


const pick = async (p, ...ids) => { for (const id of ids) await p.locator(`[data-sel=${id}]`).check(); }; // de a uno: al aparecer la barra la lista baja
const bar = p => p.locator('#bulkbar');

// ── Selección y barra ──
let { p, errs } = await open({ width: 1440, height: 1500 }, mkCfg());
await nav('productos')(p); await p.waitForTimeout(300);
ok('cada fila tiene su casilla con nombre accesible', (await p.locator('[data-sel]').count()) === 4 && /Seleccionar: Pack x12/.test(await p.locator('[data-sel=p0]').getAttribute('aria-label')));
ok('sin selección no hay barra', await bar(p).isHidden() && await p.locator('#selall-wrap').isVisible());
await pick(p, 'p0', 'p2');
ok('al tildar dos aparece la barra con "2 seleccionados"', await bar(p).isVisible() && /2 seleccionados/.test(await bar(p).textContent()));
ok('tildar no abre la edición', !(await p.locator('#item-dialog').evaluate(d => d.open)));
ok('"Seleccionar todo" queda a medias (indeterminado)', await p.locator('#sel-all').evaluate(c => c.indeterminate && !c.checked));
await p.locator('#sel-all').check(); await p.waitForTimeout(150);
ok('Seleccionar todo tilda las 4 filas', (await p.locator('[data-sel]:checked').count()) === 4 && /4 seleccionados/.test(await bar(p).textContent()));
await p.locator('#sel-all').uncheck(); await p.waitForTimeout(150);
ok('destildar todo oculta la barra', await bar(p).isHidden());
await pick(p, 'p0', 'p1'); await p.locator('[data-bulk=clear]').click(); await p.waitForTimeout(150);
ok('Cancelar limpia la selección', (await p.locator('[data-sel]:checked').count()) === 0 && await bar(p).isHidden());

// ── Ocultar / Mostrar en lote + Deshacer ──
await pick(p, 'p0', 'p1', 'p2'); await p.locator('[data-bulk=hide]').click(); await p.waitForTimeout(400);
let st = Object.fromEntries((await dbItems(p, 'productos')).map(r => [r.id, r.a]));
ok('Ocultar en lote: los tres quedan ocultos y el cuarto no se toca', !st.p0 && !st.p1 && !st.p2 && st.p3 === true, JSON.stringify(st));
ok('el aviso lo cuenta y ofrece Deshacer; la selección se limpia', /3 elementos ocultados/.test(await p.locator('#toast').textContent()) && (await p.locator('#toast button').textContent()) === 'Deshacer' && (await p.locator('[data-sel]:checked').count()) === 0);
await p.click('#toast button'); await p.waitForTimeout(400);
st = Object.fromEntries((await dbItems(p, 'productos')).map(r => [r.id, r.a]));
ok('Deshacer devuelve a cada uno a su estado anterior (p2 seguía oculto)', st.p0 === true && st.p1 === true && st.p2 === false && st.p3 === true, JSON.stringify(st));
await pick(p, 'p2'); await p.locator('[data-bulk=show]').click(); await p.waitForTimeout(400);
ok('Mostrar en lote publica el elemento', (await dbItems(p, 'productos')).find(r => r.id === 'p2').a === true && /1 elemento ahora visible/.test(await p.locator('#toast').textContent()));

// ── Eliminar en lote + Deshacer ──
await pick(p, 'p1', 'p3'); await p.locator('[data-bulk=del]').click(); await p.waitForTimeout(300);
ok('pide confirmación antes de eliminar', /¿Eliminar 2 elementos\?/.test(await p.locator('#confirm-dialog, dialog[open]').first().textContent()));
await p.keyboard.press('Escape'); await p.waitForTimeout(200);
ok('si cancelás no se borra nada', (await dbItems(p, 'productos')).length === 4);
await p.locator('[data-bulk=del]').click(); await p.waitForTimeout(250); await p.locator('dialog[open] button:has-text("Eliminar")').click(); await p.waitForTimeout(500);
ok('confirmado: se borran los dos y quedan Pack x12 y Remera', (await names(p)).join('|') === 'Pack x12|Remera' && (await dbItems(p, 'productos')).length === 2);
await p.click('#toast button'); await p.waitForTimeout(500);
const back = await dbItems(p, 'productos');
ok('Deshacer los restaura con sus mismos ids y datos', back.length === 4 && ['p1', 'p3'].every(id => back.some(r => r.id === id)) && (await names(p)).includes('Vaso') && (await names(p)).includes('Pack x6'), JSON.stringify(back));

// ── Arrastrar para ordenar ──
const drag = async (id, toId, below = false) => {
  const h = p.locator(`[data-drag=${id}]`), t = p.locator(`.admin-row[data-open-row=${toId}]`);
  const hb = await h.boundingBox(), tb = await t.boundingBox();
  await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down();
  await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 6, { steps: 3 });
  await p.mouse.move(hb.x + hb.width / 2, below ? tb.y + tb.height - 6 : tb.y + 6, { steps: 12 }); await p.waitForTimeout(120);
};
await drag('p3', 'p0'); 
ok('mientras se arrastra, la fila se ve levantada y se mueve sola', await p.locator('.admin-row.dragging').count() === 1 && (await names(p))[0] === 'Pack x6', (await names(p)).join('|'));
await p.mouse.up(); await p.waitForTimeout(500);
ok('al soltar, el nuevo orden queda guardado en la base', (await dbItems(p, 'productos')).map(r => r.id).join(',') === 'p3,p0,p1,p2', JSON.stringify(await dbItems(p, 'productos')));
ok('las posiciones quedan 0..3 sin repetirse', (await dbItems(p, 'productos')).map(r => r.pos).join(',') === '0,1,2,3');
ok('el aviso "Orden guardado" ofrece Deshacer', /Orden guardado/.test(await p.locator('#toast').textContent()) && (await p.locator('#toast button').textContent()) === 'Deshacer');
await p.click('#toast button'); await p.waitForTimeout(500);
ok('Deshacer el orden vuelve a p0,p1,p2,p3', (await dbItems(p, 'productos')).map(r => r.id).join(',') === 'p0,p1,p2,p3' && (await names(p))[0] === 'Pack x12');
await drag('p0', 'p3', true); await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(400);
ok('Escape mientras arrastrás cancela y no cambia nada', (await dbItems(p, 'productos')).map(r => r.id).join(',') === 'p0,p1,p2,p3' && (await names(p))[0] === 'Pack x12');
await p.click('[data-a=down][data-id=p0]'); await p.waitForTimeout(400);
ok('los botones ↑ ↓ siguen funcionando', (await names(p))[0] === 'Vaso');
await p.locator('[data-filter=visibles]').click(); await p.waitForTimeout(200);
ok('con un filtro activo no hay manijas de arrastre (no tendría sentido ordenar)', (await p.locator('[data-drag]').count()) === 0 && (await p.locator('[data-sel]').count()) > 0);
await nav('comunidad')(p); await p.waitForTimeout(300);
ok('cambiar de sección limpia la selección', await bar(p).isHidden());
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Videos en lote: el archivo se borra al vencer el plazo y no si se deshace ──
({ p, errs } = await open({ width: 1440, height: 900 }, mkCfg()));
await nav('comunidad')(p); await p.waitForTimeout(300); await pick(p, 'c1'); await p.locator('[data-bulk=del]').click(); await p.waitForTimeout(250); await p.locator('dialog[open] button:has-text("Eliminar")').click(); await p.waitForTimeout(400);
ok('video en lote: el archivo no se borra mientras se puede deshacer', (await p.evaluate(() => (window.__removed || []).length)) === 0);
await p.click('#toast button'); await p.waitForTimeout(500);
ok('video en lote: deshacer lo trae de vuelta sin borrar el archivo', (await names(p)).join('|') === 'Clip' && (await p.evaluate(() => (window.__removed || []).length)) === 0);
await p.close();

// ── Celular: casilla, manija y barra al alcance del dedo ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg()));
await p.evaluate(() => document.querySelector('#nav [data-view=productos]').click()); await p.waitForTimeout(300);
const m = await p.evaluate(() => { const r = x => document.querySelector(x).getBoundingClientRect(); return { chk: r('.rsel'), drag: r('[data-drag]'), vw: innerWidth, sw: document.documentElement.scrollWidth }; });
ok('celular: casilla y manija miden al menos 36 px y no hay scroll horizontal', m.chk.width >= 36 && m.chk.height >= 36 && m.drag.width >= 36 && m.drag.height >= 36 && m.sw <= m.vw, JSON.stringify(m));
await p.locator('[data-sel=p0]').check({ force: true }); await p.waitForTimeout(200);
const g = await p.evaluate(() => { const b = document.querySelector('#bulkbar').getBoundingClientRect(); return { top: b.top, inside: b.left >= 0 && b.right <= innerWidth }; });
ok('celular: la barra de lote se ve completa', g.inside && await bar(p).isVisible(), JSON.stringify(g));
ok('celular: manija con "touch-action:none" para poder arrastrar con el dedo', await p.locator('[data-drag]').first().evaluate(e => getComputedStyle(e).touchAction === 'none'));
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Accesibilidad (axe) ──
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('AVISO axe-core no está instalado: se omite'); }
if (AXE) for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const pg = await ctx.newPage(); const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await pg.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await pg.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mkCfg()) })); await pg.route('https://api.open-meteo.com/**', r => r.abort()); await pg.route('https://fonts.*/**', r => r.abort());
  await pg.goto('https://upsky-cms.test/'); await pg.waitForSelector('#app:not([hidden])'); await pg.waitForTimeout(400);
  await pg.evaluate(() => document.querySelector('#nav [data-view=productos]').click()); await pg.waitForTimeout(300);
  await pg.locator('[data-sel=p0]').check(); await pg.locator('[data-sel=p1]').check(); await pg.waitForTimeout(200);
  await pg.addScriptTag({ content: AXE });
  const v = await pg.evaluate(async () => (await axe.run(document.querySelector('#section-view'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 60)));
  ok(`axe · lista con selección y barra (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await ctx.close();
}
await browser.close();
