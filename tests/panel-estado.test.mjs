// Prueba del panel con una base simulada: arranque, "Estado del sitio", errores y avisos.
// Ejecutar: node tests/panel-estado.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };

const FAKE = (cfg) => `(function(){
  const cfg = ${JSON.stringify(cfg)}; const calls = (window.__calls = []);
  const mk = (table) => { const st = { table, filters: {}, op: 'select', payload: null };
    const b = new Proxy(function(){}, { get(t, k) {
      if (k === 'then') return (res, rej) => Promise.resolve(run(st)).then(res, rej);
      if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve(run(st, true));
      if (k === 'insert' || k === 'update' || k === 'upsert' || k === 'delete') return (p) => { st.op = k; st.payload = p; return b; };
      if (k === 'eq') return (c, v) => { st.filters[c] = v; return b; };
      if (k === 'select') return (c, o) => { st.sel = c; st.opts = o; return b; };
      return () => b; } }); return b; };
  function run(st, one) { calls.push([st.table, st.op, JSON.stringify(st.filters), JSON.stringify(st.payload)]);
    if (st.op !== 'select') return { data: null, error: null };
    let rows = (cfg.tables[st.table] || []).filter(r => Object.entries(st.filters).every(([k, v]) => r[k] === v));
    if (st.opts && st.opts.head) return { data: null, error: null, count: rows.length };
    return one ? { data: rows[0] || null, error: null } : { data: rows, error: null }; }
  window.supabase = { createClient: (u, k, o) => { window.__opts = o; return {
    auth: { getSession: async () => ({ data: { session: { user: { email: cfg.email }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }), signOut: async () => ({}), refreshSession: async () => cfg.refreshFails ? { data: { session: null }, error: { message: 'refresh_token_not_found' } } : { data: { session: { access_token: 'NUEVO' } }, error: null }, getUser: async () => ({ data: { user: { email: cfg.email } } }) },
    from: mk, rpc: async (n, a) => { calls.push(['rpc', n, JSON.stringify(a)]); return { data: null, error: null }; },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }) }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) } }; } };
})();`;

const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
const checks = (okMap, minAgo = 1) => ['sitio', 'panel', 'base', 'contenido', 'archivos'].flatMap((t, i) => [0, 5, 10].map((d, j) => ({ id: i * 3 + j, target: t, ok: j === 0 ? okMap[t] !== false : true, ms: 120, checked_at: ago(minAgo + d) })));
async function open(browser, cfg, vp = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(600);
  return { p, errs };
}
const member = (role, sup) => ({ email: 'x@up.com', role, name: 'X', is_support: sup });
const items = [];
const browser = await chromium.launch();

// 1) Soporte, todo bien, con un error abierto
let cfg = { email: 'x@up.com', tables: { team_members: [member('admin', true)], items, health_checks: checks({}), app_errors: [{ id: 7, message: "TypeError: Cannot read properties of null (reading 'x')", view: 'productos', count: 3, last_seen: ago(12), who: 'cliente@up.com', resolved: false }] } };
let { p, errs } = await open(browser, cfg);
ok('arranca sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.click('#um-btn'); ok('el menú tiene "Estado del sitio"', (await p.textContent('#um-menu')).includes('Estado del sitio')); await p.click('[data-um=estado]'); await p.waitForTimeout(500);
ok('banner "Todo funciona"', (await p.textContent('.es-banner')).includes('Todo funciona'));
ok('5 tarjetas de chequeo', (await p.$$('.es-card')).length === 5);
ok('soporte ve los errores del panel', (await p.textContent('#estadoview')).includes('TypeError'));
await p.screenshot({ path: path.join(root, 'tests', 'estado-ok.png'), fullPage: true }).catch(() => {});
await p.click('[data-es-res="7"]'); await p.waitForTimeout(300);
ok('"Marcar resuelto" actualiza la fila', (await p.evaluate(() => window.__calls)).some(c => c[0] === 'app_errors' && c[1] === 'update' && c[3] === '{"resolved":true}'));
ok('la campana avisa de errores sin resolver (soporte)', await p.evaluate(() => document.querySelector('#push-btn').getAttribute('aria-label')).then(l => /sin leer/.test(l)));
await p.evaluate(() => { setTimeout(() => { throw new Error('boom de prueba'); }, 0); }); await p.waitForTimeout(300);
ok('un error del panel se informa con report_error', (await p.evaluate(() => window.__calls)).some(c => c[0] === 'rpc' && c[1] === 'report_error' && /boom de prueba/.test(c[2])));
await p.evaluate(() => { setTimeout(() => { throw new Error('Failed to fetch'); }, 0); }); await p.waitForTimeout(300);
ok('el ruido de conexión no se informa', !(await p.evaluate(() => window.__calls)).some(c => c[0] === 'rpc' && /Failed to fetch/.test(c[2])));
await p.close();

// 1b) Las barritas de disponibilidad (con un día entero de revisiones) tienen que entrar en su tarjeta, en cualquier tamaño de pantalla
for (const vp of [{ width: 1170, height: 584 }, { width: 1360, height: 900 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
  const many = ['sitio', 'panel', 'base', 'contenido', 'archivos'].flatMap((t, i) => Array.from({ length: 96 }, (_, j) => ({ id: i * 96 + j + 1, target: t, ok: j % 37 !== 5, ms: 100, checked_at: ago(j * 15), detail: null })));
  const c2 = { email: 'x@up.com', tables: { team_members: [member('admin', true)], items, health_checks: many, app_errors: [] } };
  const pg = (await open(browser, c2, vp)).p;
  if (vp.width < 700) { await pg.locator('#bnav [data-more]').click(); await pg.waitForTimeout(250); await pg.evaluate(() => document.querySelector('#more-sheet [data-um=estado]').click()); }
  else { await pg.click('#um-btn'); await pg.click('[data-um=estado]'); }
  await pg.waitForTimeout(600);
  const r = await pg.evaluate(() => [...document.querySelectorAll('.es-card')].map(c => { const b = c.querySelector('.es-bars'), cr = c.getBoundingClientRect(), br = b.getBoundingClientRect(); return { n: b.children.length, over: Math.round(br.right - cr.right), scroll: b.scrollWidth - b.clientWidth, w: Math.round(br.width) }; }));
  ok(`barras de disponibilidad (24 bloques, uno por hora) dentro de su tarjeta (${vp.width}×${vp.height})`, r.length === 5 && r.every(x => x.n === 24 && x.over <= 0 && x.scroll <= 1), JSON.stringify(r));
  const hb = await pg.evaluate(() => { const b = document.querySelector('.es-bars'); return { warn: b.querySelectorAll('i.warn').length, full: b.querySelectorAll('i:not(.none)').length, w: Math.round(b.children[0].getBoundingClientRect().width) }; });
  ok(`cada hora es un bloque visible y la hora con una falla se marca en ámbar (${vp.width}×${vp.height})`, hb.warn >= 1 && hb.full >= 20 && hb.w >= 6, JSON.stringify(hb));
  if (vp.width === 1360 && process.env.SHOT) await pg.locator('.es-grid').screenshot({ path: process.env.SHOT });
  await pg.close();
}

// 2) Cliente (administrador sin soporte): el Estado del sitio es solo de soporte, aunque algo esté caído
cfg = { email: 'x@up.com', tables: { team_members: [member('admin', false)], items, health_checks: checks({ sitio: false }), app_errors: [{ id: 1, message: 'secreto interno', count: 1, last_seen: ago(1), resolved: false }] } };
({ p, errs } = await open(browser, cfg));
await p.click('#um-btn');
ok('el administrador del cliente (sin soporte) NO ve "Estado del sitio" en el menú', !(await p.textContent('#um-menu')).includes('Estado del sitio') && (await p.locator('#um-menu [data-um=estado]').count()) === 0);
await p.evaluate(() => { location.hash = '#estado'; }); await p.waitForTimeout(300);
await p.reload(); await p.waitForSelector('#app:not([hidden])'); await p.waitForTimeout(500);
ok('entrando por el enlace #estado lo manda al Inicio y no muestra el estado', (await p.locator('#estadoview').isVisible().catch(() => false)) === false && !(await p.textContent('#app')).includes('Estado del sitio'));
ok('no se piden los chequeos ni los errores (no hay alerta de caída para el cliente)', !(await p.evaluate(() => window.__calls || [])).some(c => c[0] === 'health_checks' || c[0] === 'app_errors') && !(await p.evaluate(() => document.querySelector('#push-btn').getAttribute('aria-label'))).includes('sin leer'));
await p.close();

// 3) Monitoreo mudo (último chequeo de hace 40 min) y editor sin acceso
cfg = { email: 'x@up.com', tables: { team_members: [member('admin', true)], items, health_checks: checks({}, 40), app_errors: [] } };
({ p } = await open(browser, cfg)); await p.click('#um-btn'); await p.click('[data-um=estado]'); await p.waitForTimeout(500);
ok('avisa si el monitoreo dejó de reportar', (await p.textContent('.es-banner')).includes('no está reportando')); await p.close();
cfg = { email: 'x@up.com', tables: { team_members: [member('editor', false)], items, health_checks: [], app_errors: [] } };
({ p } = await open(browser, cfg)); await p.click('#um-btn');
ok('el editor no ve "Estado del sitio"', !(await p.textContent('#um-menu')).includes('Estado del sitio')); await p.close();

// 4) Celular
cfg = { email: 'x@up.com', tables: { team_members: [member('admin', true)], items, health_checks: checks({ base: false }), app_errors: [] } };
({ p } = await open(browser, cfg, { width: 390, height: 844 })); await p.click('#um-btn'); await p.click('[data-um=estado]'); await p.waitForTimeout(500);
ok('celular: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await p.screenshot({ path: path.join(root, 'tests', 'estado-celular.png'), fullPage: true }).catch(() => {});

// 5) Sesión vencida: se renueva sola y repite el pedido; si no se puede, vuelve al ingreso con aviso
for (const refreshFails of [false, true]) {
  cfg = { email: 'x@up.com', refreshFails, tables: { team_members: [member('admin', true)], items, health_checks: checks({}), app_errors: [] } };
  ({ p } = await open(browser, cfg)); const seen = [];
  await p.route('https://stwyjbxmkwgwjwmctpki.supabase.co/rest/v1/prueba', async r => { const a = r.request().headers()['authorization'] || ''; seen.push(a); a.includes('NUEVO') ? await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":1}' }) : await r.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"JWT expired"}' }); });
  const st = await p.evaluate(async () => { const r = await window.__opts.global.fetch('https://stwyjbxmkwgwjwmctpki.supabase.co/rest/v1/prueba', { headers: { Authorization: 'Bearer viejo' } }); return r.status; });
  await p.waitForTimeout(200);
  if (!refreshFails) ok('sesión vencida: renueva y repite el pedido con el token nuevo', st === 200 && seen.length === 2 && seen[1].includes('NUEVO'), JSON.stringify(seen));
  else ok('sesión que no se puede renovar: vuelve al ingreso con aviso', !(await p.$eval('#login', e => e.hidden)) && (await p.textContent('#login-error')).includes('Por seguridad, tu sesión se cerró'));
  await p.close();
}
await browser.close();
