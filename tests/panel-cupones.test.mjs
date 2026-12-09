// Prueba de Cupones de descuento en el panel: crear (con validaciones), editar, pausar, borrar, copiar el código, estados y la placa con el cupón.
// Con una base simulada que guarda los cambios. Ejecutar: node tests/panel-cupones.test.mjs   (usa el Playwright instalado)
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





const day = (d) => new Date(Date.now() + d * 864e5).toISOString();
const mk = (extra = []) => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: false }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [], push_scheduled: [], items: [],
  coupons: extra, coupon_uses: extra.length ? [{ id: 1, coupon_id: 'c1', at: day(-1), subtotal: 20000, discount: 2000 }, { id: 2, coupon_id: 'c1', at: day(-2), subtotal: 10000, discount: 1000 }, { id: 3, coupon_id: 'c3', at: day(-3), subtotal: 9000, discount: 3000 }] : [] }, rpc: {} });
const COUPONS = [
  { id: 'c1', code: 'VERANO10', note: 'Sorteo', kind: 'percent', value: 10, min_total: 5000, starts_at: null, ends_at: day(20), max_uses: 50, uses: 12, active: true, created_by: 'x@up.com', created_at: day(-5) },
  { id: 'c2', code: 'PRONTO20', note: null, kind: 'percent', value: 20, min_total: 0, starts_at: day(5), ends_at: day(30), max_uses: null, uses: 0, active: true, created_by: 'x@up.com', created_at: day(-4) },
  { id: 'c3', code: 'FIJO3000', note: null, kind: 'fixed', value: 3000, min_total: 0, starts_at: null, ends_at: null, max_uses: 1, uses: 1, active: true, created_by: 'x@up.com', created_at: day(-3) },
  { id: 'c4', code: 'VIEJO15', note: null, kind: 'percent', value: 15, min_total: 0, starts_at: day(-40), ends_at: day(-10), max_uses: null, uses: 4, active: true, created_by: 'x@up.com', created_at: day(-45) },
  { id: 'c5', code: 'PAUSADO5', note: null, kind: 'percent', value: 5, min_total: 0, starts_at: null, ends_at: null, max_uses: null, uses: 0, active: false, created_by: 'x@up.com', created_at: day(-2) }];

const browser = await chromium.launch();
async function open(vp, rows, theme) {
  const ctx = await browser.newContext({ viewport: vp, permissions: ['clipboard-read', 'clipboard-write'] }); await ctx.addInitScript((t) => { try { localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); if (t) localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme || '');
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mk(rows)) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs, ctx };
}
const nav = (p, k) => p.evaluate(x => document.querySelector(`#nav [data-view=${x}]`).click(), k);
const goC = async p => { await nav(p, 'promos'); await p.waitForTimeout(300); await p.locator('#hubtabs [data-view=cupones]').click(); await p.waitForSelector('#cupview .sx-card'); await p.waitForTimeout(300); };
const db = p => p.evaluate(() => window.__db.coupons.map(c => ({ ...c })));
const rowOf = (p, code) => p.locator('#cupview .cu-row', { hasText: code });

{
  const v = await open({ width: 1360, height: 1400 }, COUPONS); const p = v.p;
  await nav(p, 'promos'); await p.waitForTimeout(300);
  ok('Promociones tiene dos pestañas: Promociones y Cupones', (await p.locator('#hubtabs button').allInnerTexts()).join('|') === 'Promociones|Cupones');
  await p.locator('#hubtabs [data-view=cupones]').click(); await p.waitForSelector('#cupview .sx-card'); await p.waitForTimeout(300);
  let t = await p.locator('#cupview').innerText();
  ok('la portada cuenta 1 cupón activo, 17 usos y $6.000 descontados', /1\s*cupón activo/.test(t) && /17\s*usos/.test(t) && /\$6\.000\s*descontado/.test(t), t.slice(0, 300).replace(/\s+/g, ' '));
  const st = async c => (await rowOf(p, c).locator('.cu-st').innerText()).trim();
  ok('estados: Activo, Programado, Agotado, Vencido y Pausado', (await st('VERANO10')) === 'Activo' && (await st('PRONTO20')) === 'Programado' && (await st('FIJO3000')) === 'Agotado' && (await st('VIEJO15')) === 'Vencido' && (await st('PAUSADO5')) === 'Pausado');
  const l1 = await rowOf(p, 'VERANO10').innerText();
  ok('cada cupón dice qué descuenta, la condición, la nota y los usos', /10% de descuento/.test(l1) && /compra mínima \$5\.000/.test(l1) && /12 de 50 usos/.test(l1) && /Sorteo/.test(l1), l1.replace(/\s+/g, ' '));
  ok('el de monto fijo dice cuánto descuenta', /\$3\.000 de descuento/.test(await rowOf(p, 'FIJO3000').innerText()));
  // copiar
  await rowOf(p, 'VERANO10').locator('[data-cu=copy]').click(); await p.waitForTimeout(300);
  ok('"Copiar" deja el código en el portapapeles', (await p.evaluate(() => navigator.clipboard.readText())) === 'VERANO10');
  // nuevo + validaciones
  await p.locator('[data-cu=new]').click(); await p.waitForSelector('#cu-form');
  ok('"Nuevo cupón" abre el formulario con el cursor en el código', (await p.evaluate(() => document.activeElement.dataset.cuf)) === 'code');
  await p.locator('[data-cuf=code]').fill('verano 20!x'); ok('el código se pasa a mayúsculas y saca lo que no sirve (espacios y símbolos)', (await p.inputValue('[data-cuf=code]')) === 'VERANO20X');
  await p.locator('[data-cuf=code]').fill('AB'); await p.locator('#cu-form button[type=submit]').click();
  ok('un código de menos de 3 caracteres no se acepta', /3 a 24/.test(await p.locator('#cu-err').innerText()) && (await db(p)).length === 5);
  await p.locator('[data-cuf=code]').fill('NUEVO15'); await p.locator('#cu-form button[type=submit]').click();
  ok('sin valor de descuento no se acepta', /valor del descuento/.test(await p.locator('#cu-err').innerText()));
  await p.locator('[data-cuf=value]').fill('95'); await p.locator('#cu-form button[type=submit]').click();
  ok('un porcentaje mayor a 90 no se acepta', /entre 1 y 90/.test(await p.locator('#cu-err').innerText()));
  await p.locator('[data-cuf=value]').fill('15'); await p.locator('[data-cuf=starts]').fill('2026-12-20'); await p.locator('[data-cuf=ends]').fill('2026-12-10'); await p.locator('#cu-form button[type=submit]').click();
  ok('"hasta" antes que "desde" no se acepta', /mismo día o posterior/.test(await p.locator('#cu-err').innerText()));
  await p.locator('[data-cuf=starts]').fill(''); await p.locator('[data-cuf=ends]').fill('2026-12-31'); await p.locator('[data-cuf=min_total]').fill('8000'); await p.locator('[data-cuf=max_uses]').fill('30');
  ok('la frase de resumen explica el cupón mientras se arma', /Descuenta 15% .*desde \$8\.000.*hasta el 31\/12.*máximo 30 usos/.test(await p.locator('#cu-sum').innerText()), await p.locator('#cu-sum').innerText());
  await p.locator('#cu-form button[type=submit]').click(); await p.waitForTimeout(600);
  let rows = await db(p), nw = rows.find(r => r.code === 'NUEVO15');
  ok('se guarda con código, tipo, valor, mínimo, tope de usos, quién lo creó y la fecha con hora de Argentina', nw && nw.kind === 'percent' && nw.value === 15 && nw.min_total === 8000 && nw.max_uses === 30 && nw.created_by === 'x@up.com' && nw.active === true && nw.ends_at === '2026-12-31T23:59:59-03:00' && nw.starts_at === null, JSON.stringify(nw));
  ok('el formulario se cierra y el cupón nuevo aparece en la lista', (await p.locator('#cu-form').count()) === 0 && (await rowOf(p, 'NUEVO15').count()) === 1);
  // generar
  await p.locator('[data-cu=new]').click(); await p.waitForSelector('#cu-form'); await p.locator('[data-cu=gen]').click(); await p.waitForTimeout(300);
  ok('"Generar" arma un código al azar fácil de dictar (sin 0, O, 1 ni I)', /^UPSKY-[A-HJ-NP-Z2-9]{5}$/.test(await p.inputValue('[data-cuf=code]')), await p.inputValue('[data-cuf=code]'));
  await p.locator('[data-cu-kind=fixed]').click(); await p.waitForTimeout(200);
  ok('al pasar a monto fijo cambia el nombre del campo', /Monto en pesos/.test(await p.locator('#cu-form').innerText()) && (await p.locator('[data-cuf=value]').getAttribute('max')) === null);
  await p.locator('[data-cu=cancel]').click(); await p.waitForTimeout(200); ok('"Cancelar" cierra el formulario sin guardar', (await p.locator('#cu-form').count()) === 0 && (await db(p)).length === 6);
  // editar
  await rowOf(p, 'VERANO10').locator('[data-cu=edit]').click(); await p.waitForSelector('#cu-form');
  ok('"Editar" carga los datos del cupón', (await p.inputValue('[data-cuf=code]')) === 'VERANO10' && (await p.inputValue('[data-cuf=value]')) === '10' && (await p.inputValue('[data-cuf=min_total]')) === '5000' && (await p.inputValue('[data-cuf=max_uses]')) === '50' && (await p.inputValue('[data-cuf=note]')) === 'Sorteo');
  await p.locator('[data-cuf=max_uses]').fill('5'); await p.locator('#cu-form button[type=submit]').click();
  ok('no deja bajar el máximo por debajo de los usos ya hechos (12)', /no puede ser menor a los que ya se usaron/.test(await p.locator('#cu-err').innerText()));
  await p.locator('[data-cuf=max_uses]').fill('100'); await p.locator('[data-cuf=value]').fill('12'); await p.locator('#cu-form button[type=submit]').click(); await p.waitForTimeout(500);
  rows = await db(p); const ed = rows.find(r => r.code === 'VERANO10');
  ok('al guardar cambia el cupón y no toca los usos', ed.value === 12 && ed.max_uses === 100 && ed.uses === 12, JSON.stringify(ed));
  // pausar / activar
  await rowOf(p, 'VERANO10').locator('[data-cu=toggle]').click(); await p.waitForTimeout(400);
  ok('"Pausar" lo deja pausado', (await db(p)).find(r => r.code === 'VERANO10').active === false && (await st('VERANO10')) === 'Pausado');
  await rowOf(p, 'VERANO10').locator('[data-cu=toggle]').click(); await p.waitForTimeout(400);
  ok('"Activar" lo vuelve a activar', (await db(p)).find(r => r.code === 'VERANO10').active === true && (await st('VERANO10')) === 'Activo');
  // placa
  await rowOf(p, 'VERANO10').locator('[data-cu=plaque]').click(); await p.waitForSelector('#rd-cv', { state: 'attached' }); await p.waitForTimeout(600);
  ok('"Placa" abre Piezas para redes con el cupón ya escrito', (await p.inputValue('[data-rdf=title]')) === 'Usá el código VERANO10' && (await p.inputValue('[data-rdf=big]')) === '-12%' && (await p.inputValue('[data-rdf=tag]')) === 'CUPÓN' && /desde \$5\.000/.test(await p.inputValue('[data-rdf=sub]')), await p.inputValue('[data-rdf=title]'));
  await p.evaluate(() => document.querySelector('#nav [data-view=promos]').click()); await p.waitForTimeout(300); await p.locator('#hubtabs [data-view=cupones]').click(); await p.waitForSelector('#cupview .cu-row');
  // eliminar
  await rowOf(p, 'VIEJO15').locator('[data-cu=del]').click(); await p.waitForSelector('#confirm-dialog[open]');
  ok('eliminar pide confirmación y avisa que se pierde el historial', /historial de usos/.test(await p.locator('#cf-text').innerText()));
  await p.locator('#cf-no').click(); await p.waitForTimeout(200); ok('si cancela, no se borra', (await db(p)).some(r => r.code === 'VIEJO15'));
  await rowOf(p, 'VIEJO15').locator('[data-cu=del]').click(); await p.waitForSelector('#confirm-dialog[open]'); await p.locator('#cf-yes').click(); await p.waitForTimeout(400);
  ok('al confirmar se borra', !(await db(p)).some(r => r.code === 'VIEJO15') && (await rowOf(p, 'VIEJO15').count()) === 0);
  if (AXE) { await p.addScriptTag({ content: AXE }); await p.locator('[data-cu=new]').click(); await p.waitForSelector('#cu-form'); const a = await p.evaluate(async () => (await axe.run('#cupview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad: sin problemas', !a.length, a.join(' ')); }
  ok('sin errores de JS', !v.errs.length, v.errs.join('|')); await v.ctx.close();
}
// vacío, oscuro y celular
{
  const v = await open({ width: 1360, height: 1000 }, [], 'dark'); const p = v.p; await goC(p);
  ok('sin cupones lo explica', /Todavía no creaste ningún cupón/.test(await p.locator('#cupview').innerText()));
  if (AXE) { await p.addScriptTag({ content: AXE }); await p.locator('[data-cu=new]').click(); await p.waitForSelector('#cu-form'); const a = await p.evaluate(async () => (await axe.run('#cupview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad (oscuro): sin problemas', !a.length, a.join(' ')); }
  await v.ctx.close();
}
{
  const v = await open({ width: 390, height: 844 }, COUPONS); const p = v.p;
  await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250); await p.locator('#more-sheet [data-view=promos]').click(); await p.waitForTimeout(300); await p.locator('#hubtabs [data-view=cupones]').click(); await p.waitForSelector('#cupview .cu-row');
  await p.locator('[data-cu=new]').click(); await p.waitForSelector('#cu-form'); await p.waitForTimeout(300);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok('celular: la lista y el formulario no se desbordan', ov <= 1, ov);
  await v.ctx.close();
}
await browser.close();
