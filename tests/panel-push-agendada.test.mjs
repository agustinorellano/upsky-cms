// Prueba de las notificaciones agendadas: agendar (con validaciones y atajos), ver la lista, cancelar, eliminar y la pestaña dentro de Avisos y newsletter.
// Con una base simulada que guarda los cambios. Ejecutar: node tests/panel-push-agendada.test.mjs   (usa el Playwright instalado)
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




const ago = (h) => new Date(Date.now() - h * 36e5).toISOString(), inH = (h) => new Date(Date.now() + h * 36e5).toISOString();
const mkCfg = (extra = []) => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: false }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [], items: [],
  push_scheduled: [
    { id: 'a1', title: 'Subir fotos del evento', body: 'El sábado', send_at: inH(26), repeat: 'none', status: 'pending', created_by: 'x@up.com', created_at: ago(1) },
    { id: 'a2', title: 'Revisar promos', body: '', send_at: inH(3), repeat: 'weekly', status: 'pending', created_by: 'x@up.com', created_at: ago(2) },
    { id: 'a3', title: 'Ya salió', body: 'ok', send_at: ago(30), last_sent_at: ago(30), repeat: 'none', status: 'sent', created_by: 'x@up.com', created_at: ago(40) },
    { id: 'a4', title: 'Cancelada antes', body: '', send_at: ago(5), repeat: 'none', status: 'cancelled', created_by: 'x@up.com', created_at: ago(6) }, ...extra] }, rpc: {} });

const browser = await chromium.launch();
async function open(vp, cfg) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(600);
  return { p, errs, ctx };
}
const click = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
const toLocal = (d) => { const q = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${q(d.getMonth() + 1)}-${q(d.getDate())}T${q(d.getHours())}:${q(d.getMinutes())}`; };
const rowsDb = p => p.evaluate(() => window.__db.push_scheduled.map(r => ({ title: r.title, body: r.body, status: r.status, repeat: r.repeat, by: r.created_by, at: r.send_at })));
const goPush = async p => { await click(p, '#nav [data-view=aviso]'); await p.waitForTimeout(300); await p.locator('#hubtabs [data-view=push]').click(); await p.waitForSelector('#pushview .ps-form'); };

{
  const v = await open({ width: 1360, height: 1200 }, mkCfg()); const p = v.p;
  await click(p, '#nav [data-view=aviso]'); await p.waitForTimeout(300);
  ok('"Notificaciones" es una pestaña de Avisos y newsletter', (await p.locator('#hubtabs button').allInnerTexts()).includes('Notificaciones'));
  await p.locator('#hubtabs [data-view=push]').click(); await p.waitForSelector('#pushview .ps-form');
  let t = await p.locator('#pushview').innerText();
  ok('la portada cuenta 2 agendadas, la próxima y 1 enviada', /2\s*agendadas/.test(t) && /1\s*ya enviadas/.test(t), t.slice(0, 220).replace(/\s+/g, ' '));
  ok('lista las agendadas con su fecha y cuántas veces se repite', /Subir fotos del evento/.test(t) && /Revisar promos/.test(t) && /todas las semanas/.test(t));
  ok('las enviadas y canceladas aparecen aparte', /Ya salió/.test(t) && /Cancelada antes/.test(t) && /Enviada/.test(t));
  ok('avisa que las notificaciones están apagadas en este dispositivo', /desactivadas en este dispositivo/.test(t));
  // vista previa en vivo
  await p.locator('#ps-title').fill('Hola equipo'); await p.locator('#ps-body').fill('Reunión a las 10');
  const pv = await p.locator('.ps-prev').innerText();
  ok('"Así le llega" se actualiza mientras se escribe', /Hola equipo/.test(pv) && /Reunión a las 10/.test(pv) && /Conectado/.test(pv));
  // validaciones
  await p.locator('#ps-title').fill(''); await p.locator('#ps-when').fill(toLocal(new Date(Date.now() + 3600e3)));
  await p.locator('#ps-form button[type=submit]').click();
  ok('sin título no agenda y lo explica', /Escribí el título/.test(await p.locator('#ps-err').innerText()) && (await rowsDb(p)).length === 4);
  await p.locator('#ps-title').fill('Algo'); await p.locator('#ps-when').fill(toLocal(new Date(Date.now() - 3600e3)));
  await p.locator('#ps-form button[type=submit]').click();
  ok('con una hora pasada no agenda y lo explica', /todavía no haya pasado/.test(await p.locator('#ps-err').innerText()) && (await rowsDb(p)).length === 4);
  await p.locator('#ps-when').fill('');
  await p.locator('#ps-form button[type=submit]').click();
  ok('sin fecha no agenda y lo explica', /Elegí el día y la hora/.test(await p.locator('#ps-err').innerText()) && (await rowsDb(p)).length === 4);
  // atajos
  await p.locator('[data-ps-at=tom]').click();
  const tom = await p.locator('#ps-when').inputValue(); const d = new Date(tom);
  ok('atajo "Mañana 9:00"', d.getHours() === 9 && d.getMinutes() === 0 && d.getDate() === new Date(Date.now() + 864e5).getDate());
  await p.locator('[data-ps-at=mon]').click(); const m = new Date(await p.locator('#ps-when').inputValue());
  ok('atajo "Lunes 9:00": próximo lunes a las 9', m.getDay() === 1 && m.getHours() === 9 && m.getTime() > Date.now());
  await p.locator('[data-ps-at=hour]').click(); const h = new Date(await p.locator('#ps-when').inputValue());
  ok('atajo "En 1 hora"', Math.abs(h.getTime() - (Date.now() + 3600e3)) < 120e3);
  // agendar de verdad
  await p.locator('#ps-repeat').selectOption('daily'); await p.locator('#ps-form button[type=submit]').click(); await p.waitForTimeout(500);
  let db = await rowsDb(p); const nw = db.find(r => r.title === 'Algo');
  ok('agenda: queda guardada con título, repetición, creador y hora en formato universal', nw && nw.status === 'pending' && nw.repeat === 'daily' && nw.by === 'x@up.com' && /Z$/.test(nw.at), JSON.stringify(nw));
  t = await p.locator('#pushview').innerText();
  ok('aparece en la lista (todos los días) y el formulario queda limpio', /Algo/.test(t) && /todos los días/.test(t) && (await p.locator('#ps-title').inputValue()) === '' && /3\s*agendadas/.test(t));
  // cancelar
  await p.locator('[data-ps=cancel][aria-label="Cancelar Revisar promos"]').click(); await p.waitForSelector('#confirm-dialog[open]');
  ok('cancelar pide confirmación y lo explica', /no se va a mandar ni se va a repetir/.test(await p.locator('#cf-text').innerText()));
  await p.locator('#cf-yes').click(); await p.waitForTimeout(400);
  db = await rowsDb(p);
  ok('cancelar: queda como cancelada (no se borra) y sale de las agendadas', db.find(r => r.title === 'Revisar promos').status === 'cancelled' && !/Cancelar Revisar promos/.test(await p.locator('#pushview').innerHTML()));
  // eliminar historial
  await p.locator('[data-ps=del][aria-label="Eliminar Ya salió"]').click(); await p.waitForTimeout(400);
  ok('eliminar una enviada la borra de la base', !(await rowsDb(p)).some(r => r.title === 'Ya salió'));
  ok('en el menú de avisos agendados figura entre lo que se puede apagar', await p.evaluate(() => /Avisos agendados/.test(document.documentElement.innerHTML)));
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#pushview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad: sin problemas', !a.length, a.join(' ')); }
  ok('sin errores de JS', !v.errs.length, v.errs.join('|')); await v.ctx.close();
}
// Vacío y celular
{
  const v = await open({ width: 390, height: 844 }, { ...mkCfg(), tables: { ...mkCfg().tables, push_scheduled: [] } }); const p = v.p;
  await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250); await p.locator('#more-sheet [data-view=aviso]').click(); await p.waitForTimeout(300);
  await p.locator('#hubtabs [data-view=push]').click(); await p.waitForSelector('#pushview .ps-form');
  { const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); const who = await p.evaluate(() => [...document.querySelectorAll('#pushview *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName + '.' + e.className + '#' + e.id).slice(0, 5).join(',')); ok('celular: sin nada agendado lo dice y no se desborda', /No hay nada agendado/.test(await p.locator('#pushview').innerText()) && ov <= 1, ov + ' ' + who); }
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#pushview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad (celular): sin problemas', !a.length, a.join(' ')); }
  await v.ctx.close();
}
await browser.close();
