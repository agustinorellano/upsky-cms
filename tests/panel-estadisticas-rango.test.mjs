// Estadísticas con rango de fechas (desde / hasta): atajos, validaciones, comparación con el período anterior y qué pasa si falta la actualización de la base.
// Ejecutar: node tests/panel-estadisticas-rango.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
const FAKE = (cfg) => `(function(){
  const cfg = ${JSON.stringify(cfg)};
  const mk = (table) => { const st = { table, filters: {} };
    const b = new Proxy(function(){}, { get(t, k) {
      if (k === 'then') return (res, rej) => Promise.resolve(run(st)).then(res, rej);
      if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve(run(st, true));
      if (k === 'eq') return (c, v) => { st.filters[c] = v; return b; };
      if (k === 'select') return (c, o) => { st.opts = o; return b; };
      return () => b; } }); return b; };
  function run(st, one) {
    let rows = (cfg.tables[st.table] || []).filter(r => Object.entries(st.filters).every(([k, v]) => r[k] === v));
    if (st.opts && st.opts.head) return { data: null, error: null, count: rows.length };
    return one ? { data: rows[0] || null, error: null } : { data: rows, error: null }; }
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { email: cfg.email }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }), signOut: async () => ({}), getUser: async () => ({ data: { user: { email: cfg.email } } }) },
    from: mk, rpc: async (n, a) => { (window.__rpc = window.__rpc || []).push([n, a]); if (cfg.noRange && /_range$/.test(n)) return { data: null, error: { message: 'Could not find the function public.' + n + ' in the schema cache', code: 'PGRST202' } }; const v = (cfg.rpc || {})[n]; return { data: v ?? null, error: null }; },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }) }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) } }) };
})();`;


const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(d);
const today = ymd(new Date()), add = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const SINCE = new Date(Date.now() - 400 * 864e5).toISOString();
const sum = (o = {}) => ({ days: 30, views: 120, visitors: 80, whatsapp: 9, cart: 14, since: SINCE, daily: [], pages: [{ name: 'inicio', n: 70 }], products: [], devices: [{ name: 'mobile', n: 90 }], prev: { views: 100, visitors: 90, whatsapp: 3, cart: 14 }, funnel: { visitors: 80, shop: 30, cart: 12, whatsapp: 9 }, engage: { sessions: 80, bounce: 56, multi: 16, avg: 1.5 }, heat: [], ...o });
const EXTRA = { sources: [], details: [], videos: [] };
const browser = await chromium.launch();
async function open(vp, noRange = false) {
  const cfg = { email: 'x@up.com', noRange, tables: { team_members: [{ email: 'x@up.com', role: 'admin', name: 'X', is_support: true }], items: [], health_checks: [], app_errors: [] }, rpc: { analytics_summary: sum(), analytics_extra: EXTRA, analytics_summary_range: sum({ views: 33, daily: [{ d: add(today, -2), views: 10, whatsapp: 1 }, { d: add(today, -1), views: 23, whatsapp: 2 }] }), analytics_extra_range: EXTRA } };
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#nav [data-view=stats]').click()); await p.waitForTimeout(600);
  return { p, errs };
}
const calls = p => p.evaluate(() => window.__rpc.map(c => c[0] + ':' + JSON.stringify(c[1])));

let { p, errs } = await open({ width: 1440, height: 900 });
ok('el filtro tiene 7, 30, 90 días, 12 meses y Personalizado', (await p.locator('.sx-hero .seg button').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()).join('|') === 'Últimos 7 días|Últimos 30 días|Últimos 90 días|12 meses|Personalizado');
ok('al arrancar usa los últimos 30 días con las funciones de siempre', (await calls(p)).includes('analytics_summary:{"p_days":30}'));
await p.locator('[data-days="365"]').click(); await p.waitForTimeout(400);
ok('"12 meses" pide 365 días', (await calls(p)).includes('analytics_summary:{"p_days":365}') && /últimos 365 días/.test(await p.locator('.sx-lead').innerText()));
await p.locator('[data-range-open]').click(); await p.waitForTimeout(200);
ok('"Personalizado" abre los atajos y las dos fechas, con foco en "Desde"', await p.locator('#sx-range').isVisible() && (await p.locator('.sx-chips button').allInnerTexts()).join('|') === 'Hoy|Ayer|Este mes|Mes pasado' && (await p.evaluate(() => document.activeElement.id)) === 'sx-from' && (await p.locator('[data-range-open]').getAttribute('aria-expanded')) === 'true');
ok('las fechas no dejan elegir días futuros (max = hoy)', (await p.locator('#sx-to').getAttribute('max')) === today && (await p.locator('#sx-from').getAttribute('max')) === today);
// validaciones
await p.fill('#sx-from', add(today, -5)); await p.fill('#sx-to', add(today, -10)); await p.locator('[data-rg-apply]').click(); await p.waitForTimeout(200);
ok('"hasta" antes que "desde" no se acepta y avisa', /mismo día o posterior/.test(await p.locator('.sx-rgerr').innerText()) && !(await calls(p)).some(c => c.includes('_range')));
await p.fill('#sx-from', add(today, -500)); await p.fill('#sx-to', today); await p.locator('[data-rg-apply]').click(); await p.waitForTimeout(200);
ok('más de 1 año no se acepta', /hasta 1 año/.test(await p.locator('.sx-rgerr').innerText()));
await p.fill('#sx-from', ''); await p.fill('#sx-to', today); await p.locator('[data-rg-apply]').click(); await p.waitForTimeout(200);
ok('sin una de las fechas pide completarlas', /las dos fechas/.test(await p.locator('.sx-rgerr').innerText()));
// aplicar un rango válido
const F = add(today, -9), T = add(today, -1);
await p.fill('#sx-from', F); await p.fill('#sx-to', T); await p.locator('[data-rg-apply]').click(); await p.waitForTimeout(500);
ok('aplicar pide analytics_summary_range y analytics_extra_range con esas fechas', (await calls(p)).includes(`analytics_summary_range:${JSON.stringify({ p_from: F, p_to: T })}`) && (await calls(p)).includes(`analytics_extra_range:${JSON.stringify({ p_from: F, p_to: T })}`), (await calls(p)).slice(-3).join(' '));
let lead = (await p.locator('.sx-lead').innerText()).replace(/\s+/g, ' ');
ok('la frase de arriba dice el rango ("del … al …") y las 33 visitas', /33 visitas/.test(lead) && /del \d+ de \w+ de \d{4} al \d+ de \w+ de \d{4}/.test(lead), lead);
ok('el botón del filtro queda marcado con el rango elegido y los otros no', (await p.locator('[data-range-open]').getAttribute('aria-pressed')) === 'true' && (await p.locator('[data-days][aria-pressed=true]').count()) === 0 && / al /.test(await p.locator('[data-range-open]').innerText()));
ok('el gráfico y la tabla cubren los 9 días del rango (con ceros donde no hubo visitas)', await (async () => { await p.locator('[data-table]').click(); const n = await p.locator('.sx-table tbody tr').count(); await p.locator('[data-table]').click(); return n === 9; })());
ok('con datos de más de un año compara con el período anterior', /frente al período anterior/.test(await p.locator('#sxview').innerText()));
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
// atajos
await p.locator('[data-range-open]').click(); await p.locator('[data-rg-from]', { hasText: 'Hoy' }).click(); await p.waitForTimeout(400);
ok('"Hoy" pide solo el día de hoy', (await calls(p)).includes(`analytics_summary_range:${JSON.stringify({ p_from: today, p_to: today })}`) && /el \d+ de \w+ de \d{4}/.test(await p.locator('.sx-lead').innerText()) && !(await p.locator('.sx-lead').innerText()).includes(' al '));
await p.locator('[data-range-open]').click(); await p.locator('[data-rg-from]', { hasText: 'Este mes' }).click(); await p.waitForTimeout(400);
ok('"Este mes" va del día 1 a hoy', (await calls(p)).includes(`analytics_summary_range:${JSON.stringify({ p_from: today.slice(0, 8) + '01', p_to: today })}`));
await p.locator('[data-range-open]').click(); await p.locator('[data-rg-from]', { hasText: 'Mes pasado' }).click(); await p.waitForTimeout(400);
const mp = (await calls(p)).filter(c => c.startsWith('analytics_summary_range')).at(-1), mj = JSON.parse(mp.split(':').slice(1).join(':'));
ok('"Mes pasado" va del 1 al último día del mes anterior', mj.p_from.endsWith('-01') && mj.p_to === add(today.slice(0, 8) + '01', -1) && mj.p_from.slice(0, 7) < today.slice(0, 7), mp);
// volver a un período normal saca el rango
await p.locator('[data-days="7"]').click(); await p.waitForTimeout(400);
ok('elegir "Últimos 7 días" saca el rango y vuelve a las funciones de siempre', (await calls(p)).at(-2) === 'analytics_summary:{"p_days":7}' && (await p.locator('[data-range-open]').innerText()).trim() === 'Personalizado' && (await p.locator('#sx-range').count()) === 0);
await p.close();

// Si la base todavía no tiene la actualización 026
({ p, errs } = await open({ width: 1440, height: 900 }, true));
await p.locator('[data-range-open]').click(); await p.locator('[data-rg-from]', { hasText: 'Ayer' }).click(); await p.waitForTimeout(500);
ok('sin la actualización 026 dice claro qué falta (y que se pueden usar los períodos de arriba)', /falta aplicar la actualización 026/.test(await p.locator('.sx-empty').innerText()) && /usá los períodos de arriba/.test(await p.locator('.sx-empty').innerText()));
await p.locator('[data-days="30"]').click(); await p.waitForTimeout(500);
ok('y al volver a "Últimos 30 días" las estadísticas se ven normales', (await p.locator('.sx-empty').count()) === 0 && (await p.locator('.sx-tile').count()) === 4);
await p.close();

// Celular
({ p, errs } = await open({ width: 390, height: 844 }));
await p.locator('[data-range-open]').click(); await p.waitForTimeout(200);
ok('celular: el filtro y las fechas entran sin scroll horizontal', await p.locator('#sx-range').isVisible() && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
ok('celular: los 5 botones del período se ven completos', await p.evaluate(() => [...document.querySelectorAll('.sx-hero .seg button')].every(b => { const r = b.getBoundingClientRect(); return r.right <= innerWidth && r.width > 40; })));
await p.close();
await browser.close();
