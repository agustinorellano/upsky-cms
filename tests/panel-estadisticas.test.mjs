// Prueba de la pantalla de Estadísticas (variaciones, embudo, rebote y horarios) con una base simulada.
// Ejecutar: node tests/panel-estadisticas.test.mjs   (usa el Playwright instalado)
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
    from: mk, rpc: async (n) => ({ data: (cfg.rpc || {})[n] ?? null, error: null }),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }) }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) } }) };
})();`;

const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
const SUMMARY = (since, extra = {}) => ({ days: 7, views: 120, visitors: 80, whatsapp: 9, cart: 14, since,
  daily: [{ d: '2026-11-26', views: 30, whatsapp: 2 }, { d: '2026-11-27', views: 50, whatsapp: 4 }], pages: [{ name: 'inicio', n: 70 }], products: [{ name: 'Pack x6', n: 8 }], devices: [{ name: 'mobile', n: 90 }, { name: 'desktop', n: 30 }],
  prev: { views: 100, visitors: 90, whatsapp: 3, cart: 14 }, funnel: { visitors: 80, shop: 30, cart: 12, whatsapp: 9 }, engage: { sessions: 80, bounce: 56, multi: 16, avg: 1.5 },
  heat: [{ dow: 2, band: 7, n: 40 }, { dow: 5, band: 4, n: 18 }, { dow: 0, band: 3, n: 2 }], ...extra });

const browser = await chromium.launch();
const EXTRA = { sources: [{ name: 'instagram', n: 30, acted: 6 }, { name: 'directo', n: 20, acted: 1 }, { name: 'l.example.com', n: 3, acted: 0 }],
  details: [{ page: 'detalle', name: 'Pack x6', n: 12 }, { page: 'evento', name: 'Noche UP SKY', n: 7 }], videos: [{ name: 'Entrenando con UP SKY', n: 25 }, { name: 'Noche de eventos', n: 9 }] };
async function statsOpen(summary, vp = { width: 1440, height: 900 }, extra = EXTRA) {
  const cfg = { email: 'x@up.com', tables: { team_members: [{ email: 'x@up.com', role: 'admin', name: 'X', is_support: true }], items: [], health_checks: [], app_errors: [] }, rpc: { analytics_summary: summary, analytics_extra: extra } };
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#nav [data-view=stats]').click()); await p.waitForTimeout(700);
  return { p, errs };
}

// 1) Con 40 días de datos: compara
let { p, errs } = await statsOpen(SUMMARY(ago(60 * 24 * 70)));
let t = await p.textContent('#sxview');
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
ok('visitas +20% frente al período anterior', /\+20% frente al período anterior/.test(t));
ok('baja con texto y no solo color (visitantes -11%)', /▼ -11% frente al período anterior/.test(t));
ok('con pocos datos previos muestra la diferencia absoluta (WhatsApp +6 frente a 3)', /\+6 frente a 3 antes/.test(t));
ok('carritos sin cambios: "= 0%"', /= 0% frente al período anterior/.test(t));
ok('embudo con 4 pasos y porcentajes', (await p.$$('.sx-fs')).length === 4 && t.includes('37,5%') && t.includes('11,3%'));
ok('rebote 70% con su mensaje', t.includes('70%') && t.includes('mira una sola página'));
ok('mapa de horarios 7 días × 8 franjas', (await p.$$('.sx-heat tbody tr')).length === 7 && (await p.$$('.sx-heat tbody td')).length === 56);
ok('mejor momento: martes de 21 a 24 h', t.includes('martes de 21 a 24 h'));
ok('el mapa tiene encabezados de fila y columna', (await p.$$('.sx-heat th[scope=row]')).length === 7 && (await p.$$('.sx-heat th[scope=col]')).length === 8);
const lead = (await p.textContent('.sx-lead')).replace(/\s+/g, ' ');
ok('portada: frase con visitas, comparación y WhatsApp', lead.includes('120 visitas') && lead.includes('▲ 20% más que en el período anterior') && lead.includes('9 personas escribieron por WhatsApp'), lead);
ok('portada: selector de período dentro (7, 30, 90 días, 12 meses y Personalizado) y con "30 días" marcado', (await p.$$('.sx-hero .seg button')).length === 5 && (await p.getAttribute('.sx-hero [data-days="30"]', 'aria-pressed')) === 'true');
ok('portada: mini gráfico de visitas por día', (await p.$$('.sx-hero-s svg path')).length === 2 && (await p.textContent('.sx-hero-s')).includes('Visitas por día'));
await p.click('.sx-hero [data-days="7"]'); await p.waitForTimeout(500);
ok('cambiar el período desde la portada actualiza la selección', (await p.getAttribute('.sx-hero [data-days="7"]', 'aria-pressed')) === 'true' && (await p.textContent('.sx-lead')).includes('en los últimos 7 días'));
await p.locator('.sx-hero').screenshot({ path: path.join(root, 'tests', 'stats-portada.png') });
await p.screenshot({ path: path.join(root, 'tests', 'stats-desktop.png'), fullPage: true }); await p.close();

// 2) Con solo 5 días de datos: no compara y lo explica
({ p } = await statsOpen(SUMMARY(ago(60 * 24 * 5))));
t = await p.textContent('#sxview');
ok('con pocos días no compara y lo explica', !/frente al período anterior/.test(t) && t.includes('hacen falta 60 días de datos'));
await p.close();

// 3) Sin recorrido ni horarios (base vacía): no se rompe
({ p, errs } = await statsOpen(SUMMARY(ago(60 * 24 * 70), { funnel: { visitors: 0, shop: 0, cart: 0, whatsapp: 0 }, engage: { sessions: 0, bounce: 0, multi: 0, avg: 0 }, heat: [] })));
ok('sin datos de recorrido, horarios ni rebote: sigue funcionando', errs.length === 0 && (await p.$$('.sx-heat')).length === 0 && (await p.$$('.sx-fs')).length === 0);
await p.close();

// 3b) Origen, detalle y videos
({ p, errs } = await statsOpen(SUMMARY(ago(60 * 24 * 70))));
t = await p.textContent('#sxview');
ok('origen: Instagram con porcentaje que pidió o agregó (20%)', t.includes('Instagram') && t.includes('20% pidieron o agregaron'));
ok('origen: "Directo" y dominios desconocidos se muestran tal cual', t.includes('Directo (sin origen)') && t.includes('l.example.com'));
ok('lo más visto distingue producto y evento', t.includes('Producto: Pack x6') && t.includes('Evento: Noche UP SKY'));
ok('videos: aclara que arrancan solos', t.includes('Entrenando con UP SKY') && t.includes('arrancan solos'));
ok('sin errores de JavaScript con lo nuevo', errs.length === 0, errs.join(' | '));
await p.close();
({ p } = await statsOpen(SUMMARY(ago(60 * 24 * 70)), undefined, { sources: [], details: [], videos: [] }));
ok('sin datos nuevos: explica que aparecen al publicar el sitio', (await p.textContent('#sxview')).includes('cuando se publique la actualización del sitio'));
await p.close();
({ p } = await statsOpen(SUMMARY(ago(60 * 24 * 70)), undefined, null));
ok('si lo nuevo no está disponible, lo de siempre se ve igual', (await p.textContent('#sxview')).includes('Recorrido de las visitas') && !(await p.textContent('#sxview')).includes('De dónde llegan'));
await p.close();

// 4) Celular
({ p } = await statsOpen(SUMMARY(ago(60 * 24 * 70)), { width: 390, height: 844 }));
ok('celular: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await p.screenshot({ path: path.join(root, 'tests', 'stats-celular.png'), fullPage: true });
await browser.close();
