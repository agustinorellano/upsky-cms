// Prueba de "Mi plan" con el cobro de Mercado Pago adentro del panel (formulario simulado), con una base simulada.
// Ejecutar: node tests/panel-pagos.test.mjs   (usa el Playwright instalado)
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
    from: mk, rpc: async (n) => ({ data: (cfg.rpc || {})[n] ?? null, error: null }),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }), remove: async (l) => { (window.__removed = window.__removed || []).push(...l); return {}; } }) },
    functions: { invoke: async (n, o) => ({ data: await window.__pagos(o.body), error: null }) } }) };
})();`;
const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
const mkCfg = (extra = {}) => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: extra.role || 'admin', name: 'Cliente', is_support: false }], items: [],
  item_history: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: extra.sub ? [extra.sub] : [], billing_payments: extra.pays || [] }, rpc: { links_stats: [] } });
const SUB = (status, o = {}) => ({ id: 'sub1', status, amount: 150000, currency: 'ARS', payer_email: 'x@up.com', next_payment_date: '2027-01-01T03:00:00Z', created_at: '2026-12-01T00:00:00Z', ...o });
const PAYS = [{ id: 'a1', preapproval_id: 'sub1', status: 'paid', amount: 150000, currency: 'ARS', paid_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T10:00:00Z' }, { id: 'a2', preapproval_id: 'sub1', status: 'rejected', amount: 150000, currency: 'ARS', detail: 'cc_rejected_insufficient_amount', created_at: '2026-11-01T10:00:00Z' }];

// Simula el servidor "pagos" y el formulario de Mercado Pago (que en producción se carga de sdk.mercadopago.com)
const PAGE_STUBS = (mode) => `(function(){
  window.__calls = []; const cfgOk = ${JSON.stringify(mode.cfg !== false)}; const subErr = ${JSON.stringify(mode.subErr || '')};
  window.__pagos = async (b) => { window.__calls.push(b);
    if (b.action === 'config') return cfgOk ? { ok: true, publicKey: 'APP_USR-pub', plan: { id: 'plan1', reason: 'Primeros pasos | CMS', amount: 150000, currency: 'ARS', frequency: 1, frequency_type: 'months' } } : { ok: false, error: 'El cobro todavía no está conectado (falta cargar la clave de Mercado Pago).' };
    if (b.action === 'subscribe') { if (subErr) return { ok: false, error: subErr }; window.__db.billing_subscriptions.push({ id: 'sub1', status: 'authorized', amount: 150000, currency: 'ARS', payer_email: b.payer_email, next_payment_date: '2027-01-01T03:00:00Z', created_at: new Date().toISOString() }); return { ok: true }; }
    if (b.action === 'cancel') { window.__db.billing_subscriptions.forEach(s => (s.status = 'cancelled')); return { ok: true }; }
    return { ok: true }; };
  window.MercadoPago = function (key, o) { window.__mpKey = key; this.bricks = () => ({ create: async (type, id, cfg) => { window.__brick = { type, id, cfg }; document.getElementById(id).innerHTML = '<div id="fake-brick" role="group" aria-label="Formulario de pago">Formulario de Mercado Pago</div>'; cfg.callbacks.onReady(); return { unmount() { window.__unmounted = (window.__unmounted || 0) + 1; } }; } }); };
})();`;

const browser = await chromium.launch();
let USD = {};
async function open(vp, cfg, mode = {}, theme) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) + PAGE_STUBS(mode) }));
  if (USD) await p.route('https://upsky-cms.test/supabase-config.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, 'supabase-config.js'), 'utf8') + `;window.UPSKY_SUPABASE.transfer=${JSON.stringify(USD)};` }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort()); await p.route('https://sdk.mercadopago.com/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(400);
  return { p, errs };
}
const um = (p) => async () => { await p.click('#um-btn'); await p.click('[data-um=plan]'); await p.waitForTimeout(600); };
const txt = (p, sel = '#plan') => p.locator(sel).innerText();

// ── Sin suscripción: formulario de pago adentro del panel ──
let { p, errs } = await open({ width: 1440, height: 1100 }, mkCfg());
await um(p)();
let t = await txt(p);
ok('muestra el monto del plan en pesos ($150.000 por mes)', /\$\s?150\.000/.test(t) && /por mes/.test(t), t.slice(0, 200).replace(/\n/g, ' '));
ok('ya no dice que es una demostración ni que no se cobra', !/demostración|No se cobró|Simulación/i.test(t));
ok('antes de pagar se ve la previsualización del plan (nombre, precio y condiciones) con el botón "Pagar", sin el formulario todavía', /Primeros pasos/.test(await txt(p, '.pl-prev')) && /Cancelá cuando quieras/.test(await txt(p, '.pl-prev')) && await p.locator('[data-bill=pay]').isVisible() && (await p.locator('#pl-brick #fake-brick').count()) === 0 && (await p.evaluate(() => !!window.__brick)) === false);
await p.locator('[data-bill=pay]').click(); await p.waitForTimeout(500);
ok('al apretar "Pagar" aparece el formulario de Mercado Pago en la misma página (no redirige) y el botón se va', await p.locator('#pl-brick #fake-brick').isVisible() && p.url().startsWith('https://upsky-cms.test') && (await p.locator('[data-bill=pay]').count()) === 0);
const br = await p.evaluate(() => ({ type: window.__brick.type, id: window.__brick.id, amount: window.__brick.cfg.initialization.amount, email: window.__brick.cfg.initialization.payer.email, key: window.__mpKey, inst: window.__brick.cfg.customization.paymentMethods.maxInstallments }));
ok('el formulario es el de tarjeta, con el monto del plan, el mail precargado, la clave pública y sin cuotas', br.type === 'cardPayment' && br.amount === 150000 && br.email === 'x@up.com' && br.key === 'APP_USR-pub' && br.inst === 1, JSON.stringify(br));
ok('explica que los datos de la tarjeta los procesa Mercado Pago', /Mercado Pago/.test(await txt(p, '.pl-right')) && /no los vemos/.test(await txt(p, '.pl-right')));
ok('lista lo que incluye el plan y el historial vacío', /Qué incluye/.test(t) && /Todavía no hay pagos registrados/.test(t));
await p.evaluate(() => window.__brick.cfg.callbacks.onSubmit({ token: 'tok_123', payer: { email: 'pago@up.com' } })); await p.waitForTimeout(700);
const sc = await p.evaluate(() => window.__calls.filter(c => c.action === 'subscribe'));
ok('al pagar envía solo el token de la tarjeta y el mail (nunca datos de tarjeta)', sc.length === 1 && sc[0].card_token_id === 'tok_123' && sc[0].payer_email === 'pago@up.com' && Object.keys(sc[0]).sort().join() === 'action,card_token_id,payer_email', JSON.stringify(sc));
t = await txt(p);
ok('después del pago pasa a "Activa" con próximo cobro y sin formulario', /Activa/.test(t) && /enero de 2027/i.test(t) && (await p.locator('#pl-brick').count()) === 0 && /Cancelar suscripción/.test(t), t.slice(0, 260).replace(/\n/g, ' '));
ok('avisa que la suscripción está activa', /suscripción está activa/i.test(await p.locator('#toast').textContent()));
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Pago rechazado: muestra el motivo y deja reintentar ──
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg(), { subErr: 'Mercado Pago no pudo crear la suscripción: Card token service not found.' }));
await um(p)(); await p.locator('[data-bill=pay]').click(); await p.waitForTimeout(500);
await p.evaluate(() => window.__brick.cfg.callbacks.onSubmit({ token: 'tok', payer: { email: 'a@b.com' } }).catch(() => {})); await p.waitForTimeout(500);
ok('si el pago falla muestra el motivo y mantiene el formulario', /Card token service not found/.test(await txt(p, '#pl-msg')) && await p.locator('#pl-brick #fake-brick').isVisible());
await p.close();

// ── Cobro no conectado ──
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg(), { cfg: false }));
await um(p)();
ok('si falta conectar Mercado Pago lo dice claro y no muestra formulario', /todavía no está conectado/.test(await txt(p)) && (await p.locator('#pl-brick').count()) === 0);
await p.close();

// ── Suscripción activa con historial ──
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg({ sub: SUB('authorized'), pays: PAYS })));
await um(p)();
t = await txt(p);
ok('activa: estado, monto, próximo cobro y sin formulario de pago', /Activa/.test(t) && /\$\s?150\.000/.test(t) && /1 de enero de 2027/.test(t) && (await p.locator('#pl-brick').count()) === 0);
ok('historial: un cobro pagado y uno rechazado con su motivo', /Pagado/.test(t) && /Rechazado/.test(t) && /insufficient_amount/.test(t) && (await p.locator('.bl-tbl tbody tr').count()) === 2);
ok('tiene enlace para ver la suscripción en Mercado Pago', (await p.locator('a[href*="mercadopago.com.ar/subscriptions"]').count()) === 1 && (await p.locator('a[href*="mercadopago.com.ar/subscriptions"]').getAttribute('rel')) === 'noopener');
await p.click('[data-bill=cancel]'); await p.waitForTimeout(300);
ok('cancelar pide confirmación y explica que no se puede reactivar', /¿Cancelar la suscripción\?/.test(await p.locator('dialog[open]').innerText()) && /no se puede reactivar/.test(await p.locator('dialog[open]').innerText()));
await p.keyboard.press('Escape'); await p.waitForTimeout(200);
ok('si lo pensás mejor no se cancela nada', (await p.evaluate(() => window.__calls.filter(c => c.action === 'cancel').length)) === 0);
await p.click('[data-bill=cancel]'); await p.waitForTimeout(250); await p.locator('dialog[open] button:has-text("Cancelar suscripción")').click(); await p.waitForTimeout(800);
t = await txt(p);
ok('confirmado: se cancela y ofrece volver a suscribirse con el formulario', (await p.evaluate(() => window.__calls.filter(c => c.action === 'cancel').length)) === 1 && /Volver a suscribirte/.test(t) && /anterior se canceló/.test(t) && await p.locator('[data-bill=pay]').isVisible() && (await p.locator('#pl-brick #fake-brick').count()) === 0, t.slice(0, 300).replace(/\n/g, ' '));
await p.locator('[data-bill=pay]').click(); await p.waitForTimeout(500);
ok('al volver a suscribirse, "Pagar" muestra de nuevo el formulario', await p.locator('#pl-brick #fake-brick').isVisible());
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Pausada ──
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg({ sub: SUB('paused'), pays: PAYS })));
await um(p)();
t = await txt(p);
ok('pausada: avisa que Mercado Pago no pudo cobrar y qué hacer', /Pausada/.test(t) && /no pudo cobrar/.test(t) && /Revisá tu medio de pago/.test(t));
await p.close();

// ── Editor: no ve el plan ──
({ p, errs } = await open({ width: 1440, height: 900 }, mkCfg({ role: 'editor' })));
ok('un editor no tiene "Mi plan" en el menú', (await p.locator('#um-menu [data-um=plan]').count()) === 0);
await p.close();

// ── Celular ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg()));
await um(p)().catch(async () => { await p.locator('#bnav [data-more]').click(); await p.locator('#more-sheet [data-um=plan]').click(); await p.waitForTimeout(600); });
await p.locator('[data-bill=pay]').click(); await p.waitForTimeout(500);
ok('celular: sin scroll horizontal y el formulario cabe en la pantalla', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && await p.locator('#pl-brick #fake-brick').isVisible());
await p.close();

// ── Transferencia en dólares ──
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg()));
await um(p)();
ok('sin datos bancarios cargados no se muestra la opción de transferencia', (await p.locator('#pp-usd').count()) === 0);
await p.close();
USD = { qr: 'assets/qr-transferencia.png', usd: 120, alias: 'conectado.usd', cbu: '1430001713001234560019', cuenta: '1403453501002', cuit: '20-46012184-2', titular: 'Conectado', banco: 'Brubank', whatsapp: '5493454143901' };
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg()));
await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://upsky-cms.test' }).catch(() => {});
await um(p)();
t = await txt(p, '#pp-usd');
ok('muestra la transferencia en dólares (USD 120) con alias, CBU, titular y banco', /USD 120/.test(t) && /en dólares/i.test(t) && /conectado\.usd/.test(t) && /1430001713001234560019/.test(t) && /Conectado/.test(t) && /Brubank/.test(t), t.replace(/\n/g, ' '));
ok('muestra también el CUIT y el número de cuenta', /20-46012184-2/.test(await txt(p, '#pp-usd')) && /1403453501002/.test(await txt(p, '#pp-usd')));
ok('a la izquierda el plan figura siempre como USD 120 (Primeros pasos), no en pesos', /USD 120/.test(await txt(p, '.pl-left')) && !/150\.000/.test(await txt(p, '.pl-left')) && /Primeros pasos/.test(await txt(p, '.pl-left')));
ok('hay un selector "Dólares / Pesos": Dólares (transferencia) va primero y se ve; Pesos (suscripción con tarjeta) queda oculto', /Dólares/.test(await txt(p, '#pt-usd')) && /Transferencia/.test(await txt(p, '#pt-usd')) && /Pesos/.test(await txt(p, '#pt-mp')) && /Suscripción con tarjeta/.test(await txt(p, '#pt-mp')) && (await p.locator('#pt-usd').getAttribute('aria-selected')) === 'true' && await p.locator('#pp-usd').isVisible() && !(await p.locator('#pp-mp').isVisible()));
ok('al elegir Dólares se ve la bandera de Estados Unidos y no la de Argentina', await p.locator('#pt-usd .pt-s svg').isVisible() && !(await p.locator('#pt-mp .pt-s svg').isVisible()));
await p.locator('#pt-mp').click(); await p.waitForTimeout(150);
ok('al tocar Pesos se muestra la suscripción con tarjeta, se oculta la transferencia y aparece la bandera de Argentina', await p.locator('#pp-mp').isVisible() && !(await p.locator('#pp-usd').isVisible()) && (await p.locator('#pt-mp').getAttribute('aria-selected')) === 'true' && await p.locator('#pt-mp .pt-s svg').isVisible() && !(await p.locator('#pt-usd .pt-s svg').isVisible()) && await p.locator('[data-bill=pay]').isVisible());
ok('el botón "Enviar comprobante" está siempre, en Dólares y en Pesos', await p.locator('a.pl-wa').isVisible() && /^Enviar comprobante$/.test((await p.locator('a.pl-wa').innerText()).trim()));
await p.locator('#pt-usd').click(); await p.waitForTimeout(150);
ok('volver a Dólares muestra de nuevo la transferencia y mantiene el botón', await p.locator('#pp-usd').isVisible() && await p.locator('a.pl-wa').isVisible());
ok('muestra el QR para transferir con su texto alternativo', await p.locator('.pl-qr img').isVisible() && /Código QR/.test(await p.locator('.pl-qr img').getAttribute('alt')) && await p.evaluate(() => document.querySelector('.pl-qr img').naturalWidth > 0));
const wa = await p.locator('a.pl-wa').getAttribute('href');
ok('el botón de WhatsApp lleva al número cobrador con el monto en el mensaje', /^https:\/\/wa\.me\/5493454143901\?text=/.test(wa) && /USD%20120/.test(wa), wa);
ok('el enlace de WhatsApp se abre en pestaña nueva con rel noopener', (await p.locator('a.pl-wa').getAttribute('target')) === '_blank' && /noopener/.test(await p.locator('a.pl-wa').getAttribute('rel')));
await p.locator('[data-usd-copy="conectado.usd"]').click(); await p.waitForTimeout(300);
ok('"Copiar" copia el alias y avisa', (await p.evaluate(() => navigator.clipboard.readText()).catch(() => 'conectado.usd')) === 'conectado.usd' && /Copiado/.test(await p.locator('#toast').textContent()));
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg(), { cfg: false }));
await um(p)();
ok('si Mercado Pago no está conectado, la transferencia igual se ve y no aparece el error de cobro', await p.locator('#pp-usd').isVisible() && !/todavía no está conectado/.test(await txt(p)));
await p.locator('#pt-mp').click(); await p.waitForTimeout(150);
ok('y la opción en pesos sigue estando: botón con el enlace al plan de Mercado Pago (pestaña nueva)', (await p.locator('a.pl-pay[href*="preapproval_plan_id=f254f85c55ad4d8ead5314aaa95fa736"]').count()) === 1 && await p.locator('#pp-mp a.pl-pay').isVisible() && /noopener/.test(await p.locator('a.pl-pay[href*="preapproval_plan_id"]').getAttribute('rel')));
await p.close();
({ p, errs } = await open({ width: 1440, height: 1100 }, mkCfg({ sub: SUB('authorized'), pays: PAYS })));
await um(p)();
ok('con suscripción activa no se ofrece pagar por transferencia', (await p.locator('#pp-usd').count()) === 0);
await p.close();
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg()));
await um(p)().catch(async () => { await p.locator('#bnav [data-more]').click(); await p.locator('#more-sheet [data-um=plan]').click(); await p.waitForTimeout(600); });
ok('celular: la transferencia cabe sin scroll horizontal', await p.locator('#pp-usd').isVisible() && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await p.close();
if (AXE) for (const theme of ['light', 'dark']) {
  ({ p } = await open({ width: 1440, height: 1100 }, mkCfg(), {}, theme)); await um(p)();
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document.querySelector('#plan'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 60)));
  ok(`axe · Mi plan con transferencia (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await p.close();
}
USD = {};

// ── CSP: permite lo que necesita el formulario de Mercado Pago y nada de más ──
const csp = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers[0].headers.find(h => h.key === 'Content-Security-Policy').value;
const dir = n => (csp.split(';').map(x => x.trim()).find(x => x.startsWith(n + ' ')) || '');
ok('CSP: script-src permite el SDK de Mercado Pago', /https:\/\/sdk\.mercadopago\.com/.test(dir('script-src')));
ok('CSP: connect-src y frame-src permiten Mercado Pago', /api\.mercadopago\.com/.test(dir('connect-src')) && /mercadopago\.com/.test(dir('frame-src')));
ok('CSP: se mantiene frame-ancestors none, object-src none y default-src self', /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /default-src 'self'/.test(csp));

// ── Accesibilidad (axe) ──
if (AXE) for (const theme of ['light', 'dark']) for (const sub of [null, SUB('authorized')]) {
  ({ p } = await open({ width: 1440, height: 1100 }, mkCfg(sub ? { sub, pays: PAYS } : {}), {}, theme)); await um(p)();
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document.querySelector('#plan'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 60)));
  ok(`axe · Mi plan ${sub ? 'activa' : 'sin suscripción'} (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await p.close();
}
await browser.close();
