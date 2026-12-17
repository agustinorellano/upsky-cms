// Prueba de la barra inferior del celular: atajos, hoja "Más", sección activa, escritorio sin barra y accesibilidad.
// Ejecutar: node tests/panel-menu-inferior.test.mjs   (usa el Playwright instalado)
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
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Soporte', is_support: true }],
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
const title = p => p.locator('#view-title:visible, h1:visible').first().textContent().then(t => (t || '').trim());

// ── Celular ──
let { p, errs } = await open({ width: 390, height: 844 });
const bar = p.locator('#bnav');
ok('celular: la barra inferior se ve y está pegada abajo', await bar.isVisible() && (await bar.boundingBox()).y + (await bar.boundingBox()).height >= 843);
ok('celular: 5 botones (Inicio, Catálogo, Eventos, Estadísticas, Más)', (await p.locator('#bnav button').allTextContents()).map(t => t.trim()).join('|') === 'Inicio|Catálogo|Eventos|Estadísticas|Más');
ok('celular: el menú de arriba (lista de secciones) ya no se ve', !(await p.locator('#nav').isVisible()));
ok('celular: Inicio marcado como actual', (await p.locator('#bnav [aria-current=page]').textContent()).includes('Inicio'));
ok('celular: cada botón mide al menos 44px de alto', (await p.locator('#bnav button').evaluateAll(bs => bs.every(b => b.getBoundingClientRect().height >= 44))));
await p.locator('#bnav [data-view=productos]').click(); await p.waitForTimeout(300);
ok('celular: tocar Catálogo abre la sección y la marca', /Catálogo/.test(await title(p)) && (await p.locator('#bnav [aria-current=page]').textContent()).includes('Catálogo'));
ok('celular: el contenido no queda tapado por la barra (hay espacio abajo)', await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#main-content')).paddingBottom) >= 80));
ok('celular: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

// Más
await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250);
const sheet = p.locator('#more-sheet');
ok('Más: abre la hoja con todas las secciones', await sheet.isVisible() && (await sheet.locator('h2').allTextContents()).join('|') === 'Contenido|Marketing|Análisis|Cuenta');
ok('Más: aria-expanded en el botón y foco dentro de la hoja', (await p.locator('#bnav [data-more]').getAttribute('aria-expanded')) === 'true' && await p.evaluate(() => document.querySelector('#more-sheet').contains(document.activeElement)));
const labels = (await sheet.locator('.mg button').allTextContents()).map(t => t.trim());
ok('Más: incluye Links y QR, Competencia, Editor del sitio, Ayuda, Equipo, Estado, Mi plan y Cerrar sesión', ['Links y QR', 'Competencia', 'Editor del sitio', 'Ayuda', 'Equipo', 'Estado del sitio', 'Mi plan', 'Cerrar sesión'].every(l => labels.some(x => x.startsWith(l))), labels.join(', '));
ok('Más: la sección actual (Catálogo) está marcada', (await sheet.locator('[aria-current=page]').textContent()).includes('Catálogo'));
await p.keyboard.press('Escape'); await p.waitForTimeout(150);
ok('Más: Escape la cierra y devuelve el foco', !(await sheet.isVisible()) && await p.evaluate(() => document.activeElement === document.querySelector('#bnav [data-more]')));
await p.locator('#bnav [data-more]').click(); await p.mouse.click(195, 40); await p.waitForTimeout(200);
ok('Más: tocar afuera la cierra', !(await sheet.isVisible()));
await p.locator('#bnav [data-more]').click(); await sheet.locator('[data-view=links]').click(); await p.waitForTimeout(350);
ok('Más: elegir Links y QR cambia de sección y cierra la hoja', !(await sheet.isVisible()) && /Links y QR/.test(await title(p)));
ok('Más: con una sección fuera de la barra, "Más" queda marcado', (await p.locator('#bnav [aria-current=page]').textContent()).includes('Más'));
await p.locator('#bnav [data-more]').click(); await sheet.locator('[data-um=estado]').click(); await p.waitForTimeout(350);
ok('Más: Cuenta → Estado del sitio funciona', /Estado del sitio/.test(await title(p)));
await p.locator('#bnav [data-more]').click(); await sheet.locator('[data-um=help]').click(); await p.waitForTimeout(350);
ok('Más: Cuenta → Ayuda funciona', /Ayuda/.test(await title(p)));
await p.locator('#bnav [data-view=stats]').click(); await p.waitForTimeout(300);
ok('celular: Estadísticas desde la barra', /Estadísticas/.test(await title(p)) && (await p.locator('#bnav [aria-current=page]').textContent()).includes('Estadísticas'));
ok('celular: el menú de usuario de arriba sigue funcionando', await (async () => { await p.click('#um-btn'); const v = await p.locator('#um-menu').isVisible(); await p.keyboard.press('Escape'); return v; })());
ok('celular: sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Editor (sin Equipo / Plan) ──
cfg.tables.team_members = [{ email: 'x@up.com', role: 'editor', name: 'Ed', is_support: false }];
({ p, errs } = await open({ width: 390, height: 844 }));
await p.locator('#bnav [data-more]').click();
const ed = (await p.locator('#more-sheet .mg button').allTextContents()).map(t => t.trim());
ok('editor: en Más no aparecen Equipo, Estado ni Mi plan, pero sí Ayuda y Cerrar sesión', !ed.some(l => /Equipo|Estado|Mi plan/.test(l)) && ed.includes('Ayuda') && ed.includes('Cerrar sesión'), ed.join(', '));
await p.close();
cfg.tables.team_members = [{ email: 'x@up.com', role: 'admin', name: 'Soporte', is_support: true }];

// ── Administrador del cliente (sin soporte): tiene Equipo y Mi plan, pero no Estado del sitio ──
cfg.tables.team_members = [{ email: 'x@up.com', role: 'admin', name: 'Cliente', is_support: false }];
({ p, errs } = await open({ width: 390, height: 844 }));
await p.locator('#bnav [data-more]').click();
const adm = (await p.locator('#more-sheet .mg button').allTextContents()).map(t => t.trim());
ok('administrador del cliente: en Más están Equipo y Mi plan, pero NO Estado del sitio (es solo de soporte)', adm.some(l => l.startsWith('Equipo')) && adm.some(l => l.startsWith('Mi plan')) && !adm.some(l => /Estado/.test(l)), adm.join(', '));
await p.close();
cfg.tables.team_members = [{ email: 'x@up.com', role: 'admin', name: 'Soporte', is_support: true }];

// ── Escritorio: no hay barra ──
({ p, errs } = await open({ width: 1440, height: 900 }));
ok('escritorio: no se ve la barra inferior ni la hoja', !(await p.locator('#bnav').isVisible()) && !(await p.locator('#more-sheet').isVisible()));
ok('escritorio: el menú lateral sigue visible', await p.locator('#nav').isVisible());
await p.close();

// ── Accesibilidad (axe) ──
if (AXE) for (const [theme, label] of [['light', 'claro'], ['dark', 'oscuro']]) {
  ({ p } = await open({ width: 390, height: 844 }, theme));
  await p.addScriptTag({ content: AXE });
  let v = await p.evaluate(async () => (await axe.run(document.querySelector('#bnav'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length));
  ok(`axe · barra inferior (${label}) sin violaciones`, v.length === 0, v.join(', '));
  await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250);
  v = await p.evaluate(async () => (await axe.run(document.querySelector('#more-sheet'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length));
  ok(`axe · hoja Más (${label}) sin violaciones`, v.length === 0, v.join(', '));
  await p.screenshot({ path: process.env.SHOT ? `${process.env.SHOT}/mas-${theme}.png` : '/dev/null' }).catch(() => {});
  await p.close();
}
await browser.close();
