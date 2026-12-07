// Prueba del Editor del sitio: la web real dentro del panel, con la vista previa en vivo, el toque sobre un texto,
// las páginas, el aviso, los datos de contacto, los Términos y la publicación. Necesita el repo de la web al lado.
// Ejecutar: node tests/panel-editor.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_DIR = process.env.SITE_DIR || path.join(root, '..', 'upsky-energydrink', 'prototype');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
if (!fs.existsSync(path.join(SITE_DIR, 'site-config.js'))) { console.log('AVISO: no está el repo de la web (SITE_DIR); se omite esta prueba'); process.exit(0); }
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('AVISO axe-core no está instalado: se omite'); }
const MIG = fs.readFileSync(path.join(root, 'migrations/019_textos_del_sitio.sql'), 'utf8');
const seed = [...MIG.matchAll(/select '(textos|contacto|aviso)', (\d+), (true|false), \$j\$(.*?)\$j\$::jsonb/gs)].map((m, i) => ({ id: 'x' + i, section: m[1], position: +m[2], active: m[3] === 'true', created_at: '2026-12-01', data: JSON.parse(m[4]) }));
const MIG2 = fs.readFileSync(path.join(root, 'migrations/020_preguntas_frecuentes.sql'), 'utf8');
seed.push(...[...MIG2.matchAll(/\((\d+), \$j\$(.*?)\$j\$\)/g)].map(m => ({ id: 'q' + m[1], section: 'faq', position: +m[1], active: true, created_at: '2026-12-01', data: JSON.parse(m[2]) })));
const PANEL = 'https://upsky-cms.vercel.app', SITE = 'https://www.upsky.com.ar';
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', svg: 'image/svg+xml', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon', mp4: 'video/mp4' };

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
const mkCfg = (role = 'admin') => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role, name: 'Yo', is_support: false }], items: JSON.parse(JSON.stringify(seed)), item_history: [],
  health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [] }, rpc: { links_stats: [] } });

const browser = await chromium.launch();
async function open(vp, cfg, { block = false, theme } = {}) {
  const ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const serve = (dir, extra = {}) => r => { const u = new URL(r.request().url()); const f = path.join(dir, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f), headers: extra }) : r.fulfill({ status: 404, body: '' }); };
  await p.route(`${PANEL}/**`, serve(root));
  await p.route(`${SITE}/**`, serve(SITE_DIR, block ? { 'Content-Security-Policy': "frame-ancestors 'none'" } : {}));
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://stwyjbxmkwgwjwmctpki.supabase.co/**', r => r.fulfill({ contentType: 'application/json', body: '[]' }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto(PANEL + '/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs };
}
const goEditor = async p => { await p.evaluate(() => document.querySelector('#nav [data-view=editor]').click()); await p.waitForFunction(() => document.querySelector('#ed-frame') && document.querySelector('#ed-frame').dataset.url, null, { timeout: 5000 }); };
const site = p => p.frames().find(f => f.url().startsWith(SITE));
const ready = async p => { await p.waitForFunction(() => !document.querySelector('#ed-fail') || document.querySelector('#ed-fail').hidden, null, { timeout: 8000 }); await p.waitForTimeout(500); };
const row = (p, slot) => p.evaluate(s => window.__db.items.find(i => i.data.slot === s), slot);
const txt = (fr, sel) => fr.locator(sel).first().evaluate(e => e.textContent).then(t => t.replace(/\s+/g, ' ').trim());
const state = p => p.locator('#ed-state').innerText();

// ── Entrar al editor ──
let { p, errs } = await open({ width: 1500, height: 950 }, mkCfg());
const items = await p.locator('#nav .admin-nav').allInnerTexts();
ok('menú: "Editor del sitio" es lo primero de Contenido', items.findIndex(t => /Editor del sitio/.test(t)) === items.findIndex(t => /Catálogo/.test(t)) - 1, items.slice(0, 4).join(' | '));
await goEditor(p); await ready(p);
ok('la web real se muestra dentro del panel, en modo editor', (await p.locator('#ed-frame').getAttribute('src')) === `${SITE}/index.html?editor=1` && await site(p).evaluate(() => document.documentElement.classList.contains('ed-mode')));
ok('arranca "Todo publicado" y sin nada para publicar', /Todo publicado/.test(await state(p)) && await p.locator('#ed-save').isDisabled() && await p.locator('#ed-discard').isDisabled());
ok('el panel lateral trae los campos de Inicio con sus grupos', (await p.inputValue('[name=hero_titulo]')) === 'Más energía' && (await p.locator('#ed-form .fld-group').allTextContents()).join('|') === 'Portada|Productos destacados|Comunidad|Preguntas frecuentes|Contacto');
ok('la web no manda visitas a las estadísticas desde el editor', await site(p).evaluate(() => !window.__sent) );

// ── Vista previa en vivo ──
await p.fill('[name=hero_titulo]', 'Más fuerza'); await p.fill('[name=hero_resaltado]', 'para tu finde'); await p.waitForTimeout(400);
ok('al escribir, la vista previa cambia sin guardar (título y parte resaltada)', (await txt(site(p), 'h1')).replace(/\s/g, '') === 'Másfuerzaparatufinde' && (await txt(site(p), '.hero-title-accent')) === 'para tu finde');
ok('se avisa que hay cambios sin publicar y se habilita Publicar', /Hay cambios sin publicar/.test(await state(p)) && await p.locator('#ed-save').isEnabled());
ok('nada se guardó todavía en la base', (await row(p, 'textos_inicio')).data.hero_titulo === 'Más energía');

// ── Tocar un texto de la web lo abre al costado ──
await p.locator('#ed-frame').scrollIntoViewIfNeeded();
await site(p).locator('[data-txt="inicio.destacados_titulo"]').scrollIntoViewIfNeeded();
await site(p).locator('[data-txt="inicio.destacados_titulo"]').click(); await p.waitForTimeout(500);
ok('tocar un texto en la web enfoca su campo en el panel', (await p.evaluate(() => document.activeElement && document.activeElement.name)) === 'destacados_titulo' && (await p.locator('.fld.ed-flash').count()) === 1);
ok('y lo marca en la web', await site(p).locator('[data-txt="inicio.destacados_titulo"]').evaluate(e => e.classList.contains('ed-sel')));
await p.locator('[name=comunidad_bajada]').focus(); await p.waitForTimeout(300);
ok('al entrar a un campo del panel se marca ese lugar en la web', await site(p).locator('[data-txt="inicio.comunidad_bajada"]').evaluate(e => e.classList.contains('ed-sel')) && !(await site(p).locator('[data-txt="inicio.destacados_titulo"]').evaluate(e => e.classList.contains('ed-sel'))));
const url0 = site(p).url();
await site(p).locator('.main-nav a[href="catalogo.html"]').first().click(); await p.waitForTimeout(500);
ok('los links de la web no sacan de la página que se está editando', site(p).url() === url0);

// ── Otra página, con los borradores intactos ──
await p.click('[data-edpage=catalogo]'); await p.waitForFunction(() => document.querySelector('#ed-frame').src.includes('catalogo.html')); await ready(p);
ok('Catálogo: la web cambia y el panel muestra los campos de esa página', (await p.inputValue('[name=grilla_titulo]')) === 'Energía en cada formato' && /catalogo\.html\?editor=1$/.test(site(p).url()));
ok('los cambios de Inicio siguen sin publicar', /Hay cambios sin publicar/.test(await state(p)));
await p.fill('[name=titulo]', 'Mirá todo'); await p.waitForTimeout(400);
ok('Catálogo: la vista previa sigue lo que se escribe', (await txt(site(p), 'h1')).startsWith('Mirá todo') && /en 2 secciones/.test(await state(p)));
await p.click('[data-edpage=inicio]'); await p.waitForFunction(() => document.querySelector('#ed-frame').src.includes('index.html')); await ready(p);
ok('al volver a Inicio, la web vuelve a mostrar el borrador', (await txt(site(p), '.hero-title-accent')) === 'para tu finde' && (await p.inputValue('[name=hero_resaltado]')) === 'para tu finde');

// ── Aviso ──
await p.click('[data-edctx=aviso]'); await p.waitForTimeout(300);
ok('Aviso: el panel explica para qué sirve', /¿Para qué sirve\?/.test(await p.locator('#ed-forms').innerText()));
ok('Aviso: apagado y sin mensaje, la web no muestra la cinta', (await site(p).locator('#siteNotice').count()) === 0);
await p.fill('[name=texto]', 'Envío gratis este finde'); await p.fill('[name=boton_texto]', 'Ver catálogo'); await p.selectOption('[name=destino]', 'catalogo'); await p.waitForTimeout(400);
ok('Aviso: la cinta se ve en la web mientras se escribe, aunque esté apagado', await site(p).locator('#siteNotice').isVisible() && (await txt(site(p), '#siteNotice')).includes('Envío gratis este finde'));
ok('Aviso: sin botón de cerrar dentro del editor', await site(p).locator('.site-notice-x').isHidden());
await p.click('[data-edctx=page]'); await p.waitForTimeout(200);
await site(p).locator('#siteNotice .site-notice-text').click(); await p.waitForTimeout(400);
ok('tocar la cinta en la web abre el aviso en el panel', (await p.locator('[data-edctx=aviso]').getAttribute('aria-pressed')) === 'true' && (await p.evaluate(() => document.activeElement.name)) === 'texto');

// ── Datos de contacto ──
await p.click('[data-edctx=contacto]'); await p.waitForTimeout(300);
await p.fill('[name=whatsapp]', '5491122334455'); await p.fill('[name=instagram]', 'nuevamarca'); await p.waitForTimeout(400);
ok('Contacto: los links de WhatsApp e Instagram de la web cambian en vivo', await site(p).locator('a[href*="wa.me/"]').evaluateAll(as => as.length > 3 && as.every(a => a.href.includes('wa.me/5491122334455'))) && await site(p).locator('a[href*="instagram.com/"]').evaluateAll(as => as.every(a => a.href.includes('instagram.com/nuevamarca'))));
await site(p).locator('[data-contact="email"]').scrollIntoViewIfNeeded(); await site(p).locator('[data-contact="email"]').click(); await p.waitForTimeout(400);
ok('tocar un dato de contacto en la web abre Contacto en el panel', (await p.locator('[data-edctx=contacto]').getAttribute('aria-pressed')) === 'true');

// ── Validaciones al publicar ──
await p.fill('[name=whatsapp]', 'abc'); await p.click('#ed-save'); await p.waitForTimeout(400);
ok('publicar con un WhatsApp inválido muestra el motivo y lleva al campo', /entre 8 y 15 números/.test(await p.locator('#ed-err').innerText()) && (await p.locator('[data-edctx=contacto]').getAttribute('aria-pressed')) === 'true');
ok('y no se guardó nada', (await row(p, 'textos_inicio')).data.hero_titulo === 'Más energía' && (await row(p, 'contacto')).data.whatsapp === '5493454143901');
await p.fill('[name=whatsapp]', '5491122334455'); await p.click('[data-edctx=aviso]'); await p.waitForTimeout(200);
await p.locator('.sw[name=__active]').check(); await p.waitForTimeout(200);

// ── Publicar ──
await p.click('#ed-save'); await p.waitForTimeout(900);
const [ri, rc, ra, rcat] = [await row(p, 'textos_inicio'), await row(p, 'contacto'), await row(p, 'aviso'), await row(p, 'textos_catalogo')];
ok('publicar guarda Inicio, Catálogo, Contacto y Aviso', ri.data.hero_titulo === 'Más fuerza' && ri.data.hero_resaltado === 'para tu finde' && ri.data.slot === 'textos_inicio' && rcat.data.titulo === 'Mirá todo' && rc.data.whatsapp === '5491122334455' && ra.active === true && ra.data.texto === 'Envío gratis este finde' && ra.data.slot === 'aviso');
ok('queda "Todo publicado" y se avisa', /Todo publicado/.test(await state(p)) && /Cambios publicados/.test(await p.locator('#toast').innerText()) && await p.locator('#ed-save').isDisabled());
ok('la web sigue mostrando lo publicado', (await txt(site(p), '.hero-title-accent')) === 'para tu finde' && await site(p).locator('#siteNotice').isVisible());

// ── Términos: confirmación aparte ──
await p.click('[data-edpage=terminos]'); await p.waitForFunction(() => document.querySelector('#ed-frame').src.includes('terminos.html')); await ready(p);
ok('Términos: la web y el texto completo a un costado', (await p.inputValue('[name=texto]')).includes('## Quiénes somos') && (await site(p).locator('.tyc-block').count()) === 13);
await p.fill('[name=texto]', (await p.inputValue('[name=texto]')) + '\n## Anexo\nTexto del anexo.\n'); await p.waitForTimeout(400);
ok('Términos: la vista previa agrega la sección nueva', (await site(p).locator('.tyc-block').count()) === 14 && (await txt(site(p), '.tyc-block:last-child')).includes('Anexo'));
await p.click('#ed-save'); await p.waitForTimeout(400);
ok('Términos: pide confirmar antes de publicar un texto legal', /texto legal/.test(await p.locator('dialog[open]').last().innerText()));
await p.keyboard.press('Escape'); await p.waitForTimeout(250);
ok('Términos: si no se confirma, no se publica y el borrador sigue', !(await row(p, 'textos_terminos')).data.texto.includes('Anexo') && /Hay cambios sin publicar/.test(await state(p)));
await p.click('#ed-save'); await p.waitForTimeout(300); await p.locator('dialog[open] button:has-text("Guardar y publicar")').click(); await p.waitForTimeout(800);
ok('Términos: confirmado, se publica con la fecha de hoy', (await row(p, 'textos_terminos')).data.texto.includes('Anexo') && (await row(p, 'textos_terminos')).data.actualizado === new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }));

// ── Descartar y salir con cambios ──
await p.click('[data-edpage=inicio]'); await p.waitForFunction(() => document.querySelector('#ed-frame').src.includes('index.html')); await ready(p);
await p.fill('[name=hero_boton_1]', 'Pedí ya'); await p.waitForTimeout(300);
await p.click('#ed-discard'); await p.waitForTimeout(250);
ok('descartar pide confirmación', /¿Descartar los cambios\?/.test(await p.locator('dialog[open]').last().innerText()));
await p.locator('dialog[open] button:has-text("Descartar")').click(); await p.waitForTimeout(500);
ok('descartar vuelve a lo publicado, en el panel y en la web', (await p.inputValue('[name=hero_boton_1]')) === 'Comprá ahora' && (await txt(site(p), '.btn-hero')) === 'Comprá ahora' && /Todo publicado/.test(await state(p)));
await p.fill('[name=hero_boton_1]', 'Pedí ya'); await p.waitForTimeout(250);
await p.evaluate(() => document.querySelector('#nav [data-view=productos]').click()); await p.waitForTimeout(300);
ok('salir del editor con cambios pregunta si salir sin publicar', /¿Salir sin publicar\?/.test(await p.locator('dialog[open]').last().innerText()));
await p.keyboard.press('Escape'); await p.waitForTimeout(250);
ok('si se cancela, se queda en el editor con el borrador', (await p.locator('#editorview').isVisible()) && (await p.inputValue('[name=hero_boton_1]')) === 'Pedí ya');
await p.evaluate(() => document.querySelector('#nav [data-view=productos]').click()); await p.waitForTimeout(300); await p.locator('dialog[open] button:has-text("Salir sin publicar")').click(); await p.waitForTimeout(400);
ok('si se confirma, sale y el borrador se descarta', await p.locator('#editorview').isHidden() && (await row(p, 'textos_inicio')).data.hero_boton_1 !== 'Pedí ya');

// ── Seguridad de los mensajes ──
await goEditor(p); await ready(p);
await site(p).evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { t: 'set', texts: { inicio: { hero_titulo: 'HACKEADO' } } }, origin: 'https://evil.test', source: window.parent })));
await p.waitForTimeout(250);
ok('la web ignora mensajes que no vienen del panel', !(await txt(site(p), 'h1')).includes('HACKEADO'));
await p.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { t: 'select', key: 'aviso' }, origin: 'https://evil.test', source: document.querySelector('#ed-frame').contentWindow })));
await p.waitForTimeout(250);
ok('el panel ignora mensajes que no vienen de la web', (await p.locator('[data-edctx=page]').getAttribute('aria-pressed')) === 'true');
ok('el marco no puede abrir ventanas ni cambiar la página del panel (sandbox)', (await p.locator('#ed-frame').getAttribute('sandbox')) === 'allow-scripts allow-same-origin');
// ── Preguntas frecuentes: se ven en la vista previa y tocar una lleva a su formulario ──
await p.locator('#nav [data-view=editor]').click(); await ready(p);
ok('preguntas: la vista previa muestra las del CMS', (await site(p).locator('[data-faq=inicio] .faq-item').count()) === 6);
await site(p).locator('[data-faq=inicio] .faq-item summary').first().scrollIntoViewIfNeeded();
await site(p).locator('[data-faq=inicio] .faq-item summary').first().click(); await p.waitForTimeout(600);
ok('preguntas: tocar una en la web abre su formulario en Preguntas frecuentes', await p.locator('#item-dialog').evaluate(d => d.open) && (await p.inputValue('[name=pregunta]')) === '¿Tiene alcohol?' && /Preguntas frecuentes/.test(await p.locator('#view-title').innerText()));
await p.click('#close-dialog'); await p.waitForTimeout(250);
await goEditor(p); await ready(p);
await p.fill('[name=hero_titulo]', 'Borrador'); await p.waitForTimeout(300);
await site(p).locator('[data-faq=inicio] .faq-item summary').nth(1).scrollIntoViewIfNeeded();
await site(p).locator('[data-faq=inicio] .faq-item summary').nth(1).click(); await p.waitForTimeout(500);
ok('preguntas: con cambios sin publicar pide confirmar antes de salir', /¿Salir sin publicar\?/.test(await p.locator('dialog[open]').last().innerText()) && await p.locator('#editorview').isVisible());
await p.keyboard.press('Escape'); await p.waitForTimeout(250);
ok('preguntas: si se cancela, se queda en el editor con el borrador', await p.locator('#editorview').isVisible() && (await p.inputValue('[name=hero_titulo]')) === 'Borrador');
await site(p).locator('[data-faq=inicio] .faq-item summary').nth(1).click(); await p.waitForTimeout(400); await p.locator('dialog[open] button:has-text("Salir sin publicar")').click(); await p.waitForTimeout(600);
ok('preguntas: si se confirma, se abre la pregunta elegida', (await p.inputValue('[name=pregunta]')).includes('café') && await p.locator('#item-dialog').evaluate(d => d.open));
await p.click('#close-dialog'); await p.waitForTimeout(250);
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.context().close();

// ── Celular ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg()));
await goEditor(p); await ready(p);
ok('celular: arranca viendo la web, con pestañas Ver / Editar y sin scroll horizontal', await p.locator('[data-edview=ver]').getAttribute('aria-pressed') === 'true' && await p.locator('.ed-side').isHidden() && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await site(p).locator('[data-txt="inicio.hero_titulo"]').click(); await p.waitForTimeout(500);
ok('celular: tocar un texto pasa a "Editar" con ese campo a mano', await p.locator('.ed-side').isVisible() && await p.locator('.ed-stage').isHidden() && (await p.evaluate(() => document.activeElement.name)) === 'hero_titulo');
await p.click('[data-edview=ver]'); await p.waitForTimeout(300);
ok('celular: se vuelve a la web con "Ver"', await p.locator('.ed-stage').isVisible());
await p.context().close();

// ── Si la web no deja mostrarse en el panel (todavía no se publicó su última versión) ──
({ p, errs } = await open({ width: 1400, height: 900 }, mkCfg(), { block: true }));
await goEditor(p); await p.waitForFunction(() => !document.querySelector('#ed-fail').hidden, null, { timeout: 12000 });
ok('sin vista previa: explica qué pasa y permite reintentar', /No se pudo cargar la vista previa/.test(await p.locator('#ed-fail').innerText()) && (await p.locator('#ed-retry').count()) === 1);
await p.fill('[name=hero_titulo]', 'Más fuerza'); await p.waitForTimeout(300);
ok('sin vista previa: igual se puede escribir y se cuenta el cambio', /Hay cambios sin publicar/.test(await state(p)));
await p.click('#ed-save'); await p.waitForTimeout(700);
ok('sin vista previa: igual se puede publicar', (await row(p, 'textos_inicio')).data.hero_titulo === 'Más fuerza');
await p.context().close();

// ── Accesibilidad ──
if (AXE) for (const theme of ['light', 'dark']) {
  ({ p } = await open({ width: 1500, height: 950 }, mkCfg(), { theme })); await goEditor(p); await ready(p);
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document.querySelector('#editorview'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], exclude: [['#ed-frame']] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 70)));
  ok(`axe · editor del sitio (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await p.context().close();
}
await browser.close();
