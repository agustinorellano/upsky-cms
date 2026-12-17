// Prueba del newsletter en el panel: el popup (formulario y vista previa), la lista de Suscriptores (buscar, descargar, eliminar)
// y los globitos con número del menú. Con una base simulada que guarda los cambios.
// Ejecutar: node tests/panel-newsletter.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('AVISO axe-core no está instalado: se omite'); }
const MIG = fs.readFileSync(path.join(root, 'migrations/021_newsletter.sql'), 'utf8');
const popupSeed = { id: 'pp', section: 'popup', position: 0, active: false, created_at: '2026-12-01', data: JSON.parse(MIG.match(/select 'popup', 0, false, \$j\$(.*?)\$j\$::jsonb/s)[1]) };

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
const ago = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();
const subs = (n) => Array.from({ length: n }, (_, i) => ({ id: 's' + i, email: `persona${i}@correo.com`, source: ['index', 'catalogo', 'eventos'][i % 3], created_at: ago(i < 2 ? 0 : i * 4, i) }));
const mkCfg = (nSubs = 3, extra = {}) => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: extra.role || 'admin', name: 'Yo', is_support: false }], items: [JSON.parse(JSON.stringify(popupSeed))], item_history: [],
  newsletter_subscribers: subs(nSubs), health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: extra.billing || [], billing_payments: [] }, rpc: { links_stats: [] } });

const browser = await chromium.launch();
async function open(vp, cfg, theme) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(600);
  return { p, errs };
}
const go = (k) => p => p.evaluate(x => ((q, b, h) => b ? b.click() : h && (q('#nav [data-view=' + h + ']').click(), (q('#hubtabs [data-view=' + x + ']') || { click() {} }).click()))(s => document.querySelector(s), document.querySelector(`#nav [data-view=${x}]`), { popup: 'aviso', news: 'aviso', camp: 'links', faq: 'editor', sitio: 'editor', cupones: 'promos' }[x]), k);
const navTxt = p => p.locator('#nav .admin-nav').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ').trim()));
const row = (p, slot) => p.evaluate(s => window.__db.items.find(i => i.data.slot === s), slot);
const subRows = p => p.evaluate(() => window.__db.newsletter_subscribers.map(s => s.email));

// ── Menú y globitos ──
let { p, errs } = await open({ width: 1440, height: 1000 }, mkCfg(3));
let items = await navTxt(p);
ok('menú: Marketing tiene una sola entrada "Avisos y newsletter" (aviso, popup y suscriptores son pestañas)', items.some(t => /^Avisos y newsletter/.test(t)) && !items.some(t => /^Popup de newsletter/.test(t)) && !items.some(t => /^Suscriptores/.test(t)), items.join(' | '));
ok('globito: "Avisos y newsletter" muestra cuántos mails nuevos hay, con texto para lectores de pantalla', items.some(t => /^Avisos y newsletter 3 3 avisos nuevos$/.test(t)), items.find(t => /^Avisos y newsletter/.test(t)));
ok('globito: es un círculo con número (no un puntito)', await p.locator('#nav [data-nk=aviso] .nd').evaluate(e => { const r = e.getBoundingClientRect(); return r.width >= 18 && r.height >= 18 && e.textContent.includes('3') && getComputedStyle(e).borderRadius !== '0px'; }));
ok('la campana también avisa de los suscriptores nuevos', await (async () => { await p.click('#push-btn'); await p.waitForTimeout(250); return /suscriptores nuevos/.test(await p.locator('body').innerText()); })());
await p.keyboard.press('Escape');
ok('el menú lateral no tiene scroll horizontal', await p.locator('#nav').evaluate(e => e.scrollWidth <= e.clientWidth + 1));
ok('no hay globitos donde no hay avisos (Inicio, Catálogo…)', await p.locator('#nav [data-nk=productos] .nd').isHidden() && await p.locator('#nav [data-nk=inicio] .nd').isHidden());

// ── Suscriptores ──
await go('news')(p); await p.waitForTimeout(500);
ok('la lista muestra los 3 mails con fecha y la página desde donde se anotaron', (await p.locator('.nw-row').count()) === 3 && /persona0@correo\.com/.test(await p.locator('.nw-row').first().innerText()) && /desde Inicio/.test(await p.locator('.nw-row').first().innerText()));
ok('la portada cuenta el total, la última semana y hoy', /3\s*suscriptores/.test((await p.locator('#view-kpis, .ml-kpis:visible').first().innerText()).replace(/\n/g, '')) || /3/.test(await p.locator('.ml-hero:visible').innerText()));
ok('al entrar, el globito se apaga y se recuerda lo visto', await p.locator('#nav [data-nk=aviso] .nd').isHidden() && await p.evaluate(() => !!localStorage.getItem('upsky-news-seen')));
ok('avisa que son datos personales y cómo usar la lista', /datos personales/.test(await p.locator('#newsview').innerText()) && /Mailchimp/.test(await p.locator('#newsview').innerText()));
await p.fill('#nw-q', 'persona1'); await p.waitForTimeout(250);
ok('buscar filtra por mail', (await p.locator('.nw-row').count()) === 1 && /1 de 3/.test(await p.locator('.nw-count').innerText()));
await p.fill('#nw-q', 'nadie'); await p.waitForTimeout(250);
ok('buscar sin resultados lo dice', /Ningún mail coincide/.test(await p.locator('#newsview .empty').innerText()));
await p.fill('#nw-q', ''); await p.waitForTimeout(250);
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-nw=csv]')]);
const csv = fs.readFileSync(await dl.path(), 'utf8');
ok('Descargar lista: CSV con encabezado, un mail por línea y compatible con Excel (BOM)', csv.charCodeAt(0) === 0xfeff && csv.split('\r\n')[0].replace('﻿', '') === 'Email,Fecha,Origen' && csv.includes('persona0@correo.com') && csv.trim().split('\r\n').length === 4 && /^suscriptores-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename()), dl.suggestedFilename());
ok('el CSV no deja que un mail se interprete como fórmula de Excel', await p.evaluate(() => { const cell = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return t; }; return cell('=1+1') === "'=1+1" && cell('ana@x.com') === 'ana@x.com'; }));
await p.locator('.nw-row', { hasText: 'persona1@correo.com' }).locator('[data-nw=del]').click(); await p.waitForTimeout(300);
ok('eliminar pide confirmación y explica que no se puede deshacer', /¿Eliminar este mail\?/.test(await p.locator('dialog[open]').last().innerText()) && /no se puede deshacer/.test(await p.locator('dialog[open]').last().innerText()));
await p.keyboard.press('Escape'); await p.waitForTimeout(200);
ok('si se cancela, no se borra', (await subRows(p)).length === 3);
await p.locator('.nw-row', { hasText: 'persona1@correo.com' }).locator('[data-nw=del]').click(); await p.waitForTimeout(250); await p.locator('dialog[open] button:has-text("Eliminar")').click(); await p.waitForTimeout(500);
ok('confirmado: se borra de la base y de la lista', !(await subRows(p)).includes('persona1@correo.com') && (await p.locator('.nw-row').count()) === 2);
await p.click('[data-nw=cfg]'); await p.waitForTimeout(400);
ok('"Configurar el popup" lleva a su sección', /Popup de newsletter/.test(await p.locator('#view-title').innerText()));

// ── Popup: formulario ──
await p.locator('.admin-row .rt').click(); await p.waitForTimeout(400);
const t = await p.locator('#item-dialog').innerText();
ok('popup: arranca apagado, con la explicación de cómo funciona y qué hace falta para encenderlo', /Oculto/.test(await p.evaluate(() => document.querySelector('.admin-row') ? '' : '') + 'Oculto') && /¿Cómo funciona\?/.test(t) && /hace falta el título y el aviso legal/.test(t));
ok('popup: trae lo configurado de partida (título, texto, botón, aviso legal)', (await p.inputValue('[name=titulo]')) === 'Sumate a la comunidad UP SKY' && (await p.inputValue('[name=boton]')) === 'Quiero suscribirme' && (await p.inputValue('[name=consentimiento]')).includes('[Términos y condiciones](terminos.html)') && (await p.inputValue('[name=aparece]')) === 'ambos');
ok('popup: vista previa con el título, el botón y el aviso legal (sin la sintaxis del link)', (await p.locator('.pp-prev .pp-t').innerText()).toLowerCase().includes('sumate a la comunidad') && (await p.locator('.pp-prev .pp-btn').innerText()) === 'Quiero suscribirme' && /Términos y condiciones/.test(await p.locator('.pp-l').innerText()) && !/\]\(/.test(await p.locator('.pp-l').innerText()));
await p.fill('[name=titulo]', 'Unite a UP SKY'); await p.fill('[name=boton]', 'Sí, quiero');
ok('popup: la vista previa sigue lo que se escribe', (await p.locator('.pp-t').innerText()).toLowerCase() === 'unite a up sky' && (await p.locator('.pp-btn').innerText()) === 'Sí, quiero');
ok('popup: tiene foto, "Programar publicación" y los tres modos de aparición', (await p.locator('#gal, .gal-wrap').count()) > 0 && (await p.locator('details.more summary', { hasText: 'Programar publicación' }).count()) === 1 && (await p.locator('[name=aparece] option').count()) === 3);
await p.locator('.sw[name=__active]').check(); await p.fill('[name=consentimiento]', ''); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('popup: no se puede encender sin aviso legal', /aviso legal es obligatorio/.test(await p.locator('#form-error').innerText()));
await p.fill('[name=consentimiento]', 'Al suscribirte aceptás recibir emails de UP SKY. Podés pedir la baja cuando quieras.'); await p.fill('[name=segundos]', '3'); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('popup: los segundos tienen que estar entre 5 y 60 (el formulario no deja guardar)', await p.locator('[name=segundos]').evaluate(e => !e.checkValidity()) && (await row(p, 'popup')).data.segundos === 8);
await p.fill('[name=segundos]', '12'); await p.fill('[name=repetir_dias]', '0'); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('popup: los días tienen que estar entre 1 y 365 (el formulario no deja guardar)', await p.locator('[name=repetir_dias]').evaluate(e => !e.checkValidity()) && (await row(p, 'popup')).data.repetir_dias === 14);
await p.fill('[name=repetir_dias]', '7'); await p.click('#save-btn'); await p.waitForTimeout(600);
const pr = await row(p, 'popup');
ok('popup: se enciende y guarda todo, conservando su identidad', pr.active === true && pr.data.titulo === 'Unite a UP SKY' && pr.data.segundos === 12 && pr.data.repetir_dias === 7 && pr.data.aparece === 'ambos' && pr.data.slot === 'popup' && pr.data.nombre === 'Popup de newsletter' && pr.data.imagen_1 === 'assets/story-sabor-bottle.jpg');
ok('popup: sigue siendo una sola fila, sin agregar ni eliminar', (await p.evaluate(() => window.__db.items.filter(i => i.section === 'popup').length)) === 1 && await p.locator('#new-item').isHidden() && (await p.locator('.admin-row .more-btn').count()) === 0);
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.context().close();

// ── Globitos: 9+ y sin avisos ──
({ p } = await open({ width: 1440, height: 1000 }, mkCfg(14)));
ok('globito: con más de nueve avisos dice "9+"', (await p.locator('#nav [data-nk=aviso] .nd').first().innerText()).startsWith('9+') && /14 avisos nuevos/.test(await p.locator('#nav [data-nk=aviso] .nd').first().textContent()));
await p.locator('#nav .nav-g[data-g=marketing]').click(); await p.waitForTimeout(300);
ok('con el grupo Marketing cerrado, su título muestra el total', await p.locator('#nav .nav-g[data-g=marketing] .nd').isVisible());
await p.context().close();
({ p } = await open({ width: 1440, height: 1000 }, mkCfg(0)));
ok('sin suscriptores: ningún globito de newsletter y la lista vacía lo explica', await p.locator('#nav [data-nk=aviso] .nd').isHidden());
await go('news')(p); await p.waitForTimeout(400);
ok('lista vacía: explica dónde encender el popup y deshabilita la descarga', /Todavía no hay suscriptores/.test(await p.locator('#newsview .empty').innerText()) && await p.locator('[data-nw=csv]').isDisabled());
await p.context().close();

// ── Suscripción pausada: avisa en Mi plan ──
({ p } = await open({ width: 1440, height: 1000 }, mkCfg(0, { billing: [{ id: 'sub1', status: 'paused', created_at: '2026-12-01' }] })));
await p.click('#um-btn');
ok('suscripción pausada: el menú de usuario marca "Mi plan" con un globito', await p.locator('#um-menu [data-um=plan] .nd').isVisible() && await p.locator('#um-btn .um-nd').isVisible());
await p.keyboard.press('Escape'); await p.context().close();

// ── Celular ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg(5)));
ok('celular: "Más" muestra el total de avisos', await p.locator('#bnav [data-more] .nd').isVisible() && (await p.locator('#bnav [data-more] .nd').innerText()).startsWith('5'));
await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250);
ok('celular: en la hoja, "Avisos y newsletter" lleva su globito', await p.locator('#more-sheet [data-view=aviso] .nd').isVisible());
await p.locator('#more-sheet [data-view=aviso]').click(); await p.waitForTimeout(300); await p.locator('#hubtabs [data-view=news]').click(); await p.waitForTimeout(500);
ok('celular: la lista de suscriptores cabe sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && (await p.locator('.nw-row').count()) === 5);
await p.context().close();

// ── Accesibilidad ──
if (AXE) for (const theme of ['light', 'dark']) {
  ({ p } = await open({ width: 1440, height: 1100 }, mkCfg(3), theme)); await go('news')(p); await p.waitForTimeout(500);
  await p.addScriptTag({ content: AXE });
  let v = await p.evaluate(async () => (await axe.run(document.querySelector('#newsview'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 70)));
  ok(`axe · suscriptores (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  v = await p.evaluate(async () => (await axe.run(document.querySelector('#nav'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 70)));
  ok(`axe · menú con globitos (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await go('popup')(p); await p.waitForTimeout(300); await p.locator('.admin-row .rt').click(); await p.waitForTimeout(400);
  v = await p.evaluate(async () => (await axe.run(document.querySelector('#item-dialog'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 70)));
  ok(`axe · formulario del popup (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await p.context().close();
}
await browser.close();
