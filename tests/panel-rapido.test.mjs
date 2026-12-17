// Prueba del paquete de mejoras rápidas: precio sin superposición, aviso de cambios sin guardar, menú "⋯" para eliminar,
// "Sin foto", reloj del Inicio en celular y contraste (axe, si está disponible).
// Ejecutar: node tests/panel-rapido.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('AVISO axe-core no está instalado: se omite la prueba de contraste'); }

const FAKE = (cfg) => `(function(){
  const cfg = ${JSON.stringify(cfg)}; const calls = (window.__calls = []);
  const mk = (table) => { const st = { table, filters: {}, op: 'select' };
    const b = new Proxy(function(){}, { get(t, k) {
      if (k === 'then') return (res, rej) => Promise.resolve(run(st)).then(res, rej);
      if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve(run(st, true));
      if (k === 'insert' || k === 'update' || k === 'delete') return (p) => { st.op = k; st.payload = p; return b; };
      if (k === 'eq') return (c, v) => { st.filters[c] = v; return b; };
      if (k === 'select') return (c, o) => { st.opts = o; return b; };
      return () => b; } }); return b; };
  function run(st, one) {
    calls.push([st.table, st.op, JSON.stringify(st.filters), JSON.stringify(st.payload)]);
    if (st.op !== 'select') return { data: null, error: null };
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
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Cliente', is_support: false }],
  items: [item('p0', 'productos', true, { nombre: 'Pack Energía x12', presentacion: '12 botellas', tipo: 'Pack', precio: 17000, desc_desde_5: 10 }), item('p1', 'productos', false, { nombre: 'Vaso', tipo: 'Vaso', precio: 3000 })],
  item_history: [], health_checks: ['sitio', 'panel', 'base', 'contenido', 'archivos'].map(t => ({ target: t, ok: true, ms: 100, checked_at: ago(1) })), app_errors: [], marketing_links: [] },
  rpc: { links_stats: [] } };

const browser = await chromium.launch();
async function open(vp, theme) {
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

// ── Escritorio ──
let { p, errs } = await open({ width: 1440, height: 900 });
await nav('productos')(p); await p.waitForTimeout(400);

// 1) Fila: "Eliminar" va en un menú "⋯"
ok('"Eliminar" ya no está a la vista en cada fila', (await p.$$('.admin-row > .admin-actions > .remove')).length === 0 && (await p.locator('.rowmenu .remove:visible').count()) === 0);
const more = p.locator('[data-a=more][data-id=p0]');
ok('cada fila tiene un botón "⋯" con nombre accesible', (await more.count()) === 1 && /Más acciones: Pack Energía x12/.test(await more.getAttribute('aria-label')));
await more.click();
ok('al tocar "⋯" se abre el menú con "Eliminar…" y queda marcado como abierto', (await p.locator('.rowmenu:visible .remove').count()) === 1 && (await more.getAttribute('aria-expanded')) === 'true');
await p.keyboard.press('Escape');
ok('Escape cierra el menú', (await p.locator('.rowmenu:visible').count()) === 0 && (await more.getAttribute('aria-expanded')) === 'false');
await more.click(); await p.click('#view-title'); await p.waitForTimeout(150);
ok('tocar afuera cierra el menú', (await p.locator('.rowmenu:visible').count()) === 0);
await more.click(); await p.locator('.rowmenu:visible .remove').click(); await p.waitForTimeout(200);
ok('"Eliminar…" abre la confirmación de borrado', await p.evaluate(() => document.querySelector('#delete-dialog').open) && (await p.textContent('#delete-name')).includes('Pack Energía'));
await p.click('#delete-dialog button:has-text("Cancelar")').catch(async () => { await p.keyboard.press('Escape'); }); await p.waitForTimeout(200);

// 2) Precio sin superposición
await p.click('[data-a=edit][data-id=p0]'); await p.waitForSelector('#item-dialog[open]'); await p.waitForTimeout(300);
await p.evaluate(() => document.querySelectorAll('#fields details.more').forEach(d => d.open = true));
const ov = await p.evaluate(() => [...document.querySelectorAll('#fields .inp.has-pre, #fields .inp.has-suf')].map(w => { const i = w.querySelector('input'), a = w.querySelector('i'), ir = i.getBoundingClientRect(), ar = a.getBoundingClientRect(), cs = getComputedStyle(i), pre = w.classList.contains('has-pre'); return { name: i.name, pre, ok: pre ? parseFloat(cs.paddingLeft) >= ar.right - ir.left + 2 : parseFloat(cs.paddingRight) >= ir.right - ar.left + 2, value: i.value }; }));
ok('el "$" del precio y el "%" de los descuentos no tapan los números', ov.length >= 2 && ov.every(x => x.ok), JSON.stringify(ov));
ok('el precio muestra el valor completo (17000)', ov.find(x => x.name === 'precio').value === '17000');

// 3) Cambios sin guardar
ok('el diálogo se abre sin cambios', await p.evaluate(() => document.querySelector('#item-dialog').open));
await p.click('#cancel-dialog'); await p.waitForTimeout(250);
ok('sin cambios, "Cancelar" cierra directo (sin preguntar)', !(await p.evaluate(() => document.querySelector('#item-dialog').open)) && !(await p.evaluate(() => document.querySelector('#confirm-dialog').open)));
await p.click('[data-a=edit][data-id=p0]'); await p.waitForSelector('#item-dialog[open]');
await p.fill('[name=nombre]', 'Pack Energía x12 (nuevo)'); await p.click('#cancel-dialog'); await p.waitForTimeout(250);
ok('con cambios, "Cancelar" pregunta antes de salir y deja la edición abierta', await p.evaluate(() => document.querySelector('#confirm-dialog').open && document.querySelector('#item-dialog').open) && (await p.textContent('#cf-title')).includes('Salir sin guardar'));
await p.click('#cf-no'); await p.waitForTimeout(200);
ok('"Seguir editando" mantiene lo escrito', await p.evaluate(() => document.querySelector('#item-dialog').open) && (await p.inputValue('[name=nombre]')) === 'Pack Energía x12 (nuevo)');
await p.click('#close-dialog'); await p.waitForTimeout(200); await p.click('#cf-yes'); await p.waitForTimeout(250);
ok('"Salir sin guardar" cierra la edición', !(await p.evaluate(() => document.querySelector('#item-dialog').open)));
await p.click('[data-a=edit][data-id=p0]'); await p.waitForSelector('#item-dialog[open]');
ok('al volver a abrir, el nombre es el original (no quedó nada a medias)', (await p.inputValue('[name=nombre]')) === 'Pack Energía x12');
await p.fill('[name=nombre]', 'Otro nombre'); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
ok('Escape con cambios también pregunta', await p.evaluate(() => document.querySelector('#confirm-dialog').open && document.querySelector('#item-dialog').open));
await p.click('#cf-no'); await p.waitForTimeout(150);
await p.click('#save-btn'); await p.waitForTimeout(500);
ok('al guardar se cierra sin preguntar', !(await p.evaluate(() => document.querySelector('#item-dialog').open)) && !(await p.evaluate(() => document.querySelector('#confirm-dialog').open)));

// 4) Sin foto en el Inicio
await nav('inicio')(p); await p.waitForTimeout(400);
ok('las tarjetas del Inicio sin imagen dicen "Sin foto"', (await p.locator('.hc .im .noimg-t').count()) >= 1);
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// 5) Contraste (axe): filas ocultas, chips de Links y QR y estado en modo oscuro
if (AXE) {
  const contrast = async (vp, theme, go) => { const { p } = await open(vp, theme); await go(p); await p.waitForTimeout(500); await p.addScriptTag({ content: AXE }); const v = await p.evaluate(async () => (await axe.run(document, { runOnly: ['color-contrast'] })).violations.flatMap(x => x.nodes.map(n => n.target.join(' ').slice(0, 60)))); await p.close(); return v; };
  const um = (k) => async p => { await p.click('#um-btn'); await p.click(`[data-um=${k}]`); };
  ok('contraste: Catálogo (con un elemento oculto), claro', (await contrast({ width: 1440, height: 900 }, 'light', nav('productos'))).length === 0);
  ok('contraste: Catálogo, oscuro', (await contrast({ width: 1440, height: 900 }, 'dark', nav('productos'))).length === 0);
  ok('contraste: Links y QR (chip seleccionado)', (await contrast({ width: 1440, height: 900 }, 'light', nav('links'))).length === 0);
  ok('contraste: Estado del sitio, modo oscuro', (await contrast({ width: 1440, height: 900 }, 'dark', um('estado'))).length === 0);
}

// ── Celular: el reloj del Inicio no pisa el texto ──
({ p } = await open({ width: 390, height: 844 }));
const pos = await p.evaluate(() => { const w = document.querySelector('#wx'); w.hidden = false; w.innerHTML = '<span class="d">Miércoles, 2 de diciembre</span><span class="t">04:23 p. m.</span>'; const k = document.querySelector('.hero .kick'), a = w.getBoundingClientRect(), b = k.getBoundingClientRect(); return { clockBottom: a.bottom, kickTop: b.top, clockRight: a.right, vw: innerWidth, sameLine: Math.abs(a.top - b.top) < 12 && b.left > a.left }; });
ok('celular: el reloj queda en su propia línea, arriba del texto', pos.kickTop >= pos.clockBottom - 1 && !pos.sameLine && pos.clockRight <= pos.vw, JSON.stringify(pos));
await p.close();
await browser.close();
