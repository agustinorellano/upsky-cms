// Prueba de "Textos del sitio", "Datos de contacto" y "Aviso del sitio" en el panel, con una base simulada que guarda los cambios.
// Ejecutar: node tests/panel-textos.test.mjs   (usa el Playwright instalado)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('AVISO axe-core no está instalado: se omite'); }
const MIG = fs.readFileSync(path.join(root, 'migrations/019_textos_del_sitio.sql'), 'utf8');
// Las filas de partida son las mismas que carga la migración
const seed = [...MIG.matchAll(/select '(textos|contacto|aviso)', (\d+), (true|false), \$j\$(.*?)\$j\$::jsonb/gs)].map((m, i) => ({ id: 'x' + i, section: m[1], position: +m[2], active: m[3] === 'true', created_at: '2026-12-01', data: JSON.parse(m[4]) }));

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
const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
const mkCfg = (role = 'admin') => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role, name: 'Yo', is_support: false }], items: JSON.parse(JSON.stringify(seed)), item_history: [],
  health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [] }, rpc: { links_stats: [] } });

const browser = await chromium.launch();
async function open(vp, cfg, theme) {
  const ctx = await browser.newContext({ viewport: vp }); if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs };
}
const nav = (k) => p => p.evaluate(x => document.querySelector(`#nav [data-view=${x}]`).click(), k);
const um = (k) => async p => { await p.click('#um-btn'); await p.click(`[data-um=${k}]`); await p.waitForTimeout(400); };
const row = (p, slot) => p.evaluate(s => window.__db.items.find(i => i.data.slot === s), slot);
const navTxt = p => p.locator('#nav .admin-nav').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ').trim()));
const dlg = p => p.locator('#item-dialog');

// ── Menús ──
let { p, errs } = await open({ width: 1440, height: 1100 }, mkCfg());
const items = await navTxt(p);
ok('menú: "Textos del sitio" en Contenido y "Aviso del sitio" en Marketing', items.includes('Textos del sitio') && items.includes('Aviso del sitio'), items.join(' | '));
await p.click('#um-btn');
ok('menú de usuario: "Datos de contacto" junto a Ayuda', (await p.locator('#um-menu [data-um=contacto]').innerText()).includes('Datos de contacto'));
await p.keyboard.press('Escape');

// ── Textos del sitio: listado ──
await nav('textos')(p); await p.waitForTimeout(400);
ok('Textos: una tarjeta por página (Inicio, Catálogo, Eventos, Para negocios y Términos)', (await p.locator('.admin-row .rt').allTextContents()).join('|') === 'Textos de Inicio|Textos del Catálogo|Textos de Eventos|Textos de Para negocios|Términos y condiciones');
ok('Textos: sin eliminar, duplicar, arrastrar ni selección en lote', (await p.locator('.admin-row .more-btn, .admin-row [data-drag], .admin-row [data-sel], #selall-wrap:visible, [data-a=toggle]').count()) === 0 && await p.locator('#new-item').isHidden());
ok('Textos: no figuran como contenido en el Inicio', await (async () => { await nav('inicio')(p); await p.waitForTimeout(300); const t = await p.locator('#home').innerText(); await nav('textos')(p); await p.waitForTimeout(300); return !/Textos de Inicio|Términos y condiciones|Aviso del sitio/.test(t); })());

// ── Editar los textos de Inicio ──
await p.locator('.admin-row .rt', { hasText: 'Textos de Inicio' }).click(); await p.waitForTimeout(400);
ok('Inicio: el formulario trae los textos actuales y está agrupado', await dlg(p).evaluate(d => d.open) && (await p.inputValue('[name=hero_titulo]')) === 'Más energía' && (await p.locator('.fld-group').allTextContents()).join('|') === 'Portada|Productos destacados|Comunidad|Preguntas frecuentes|Contacto');
ok('Inicio: la parte resaltada se distingue (etiqueta "se ve en rosa")', (await p.locator('.fld.acc').count()) === 2 && /se ve en rosa/.test(await p.locator('.fld.acc').first().innerText()));
ok('Inicio: la vista del título muestra la parte resaltada aparte', (await p.locator('.tx-prev b').first().textContent()) === 'Más energía' && (await p.locator('.tx-prev span').first().textContent()) === 'para tu día');
await p.fill('[name=hero_resaltado]', 'para tu finde');
ok('Inicio: la vista del título se actualiza al escribir', (await p.locator('.tx-prev span').first().textContent()) === 'para tu finde');
await p.fill('[name=hero_titulo]', '');
ok('Inicio: con el título vacío la vista usa el original', (await p.locator('.tx-prev b').first().textContent()) === 'Más energía');
ok('Inicio: cada campo muestra su original y su contador', /Original: “Más energía”/.test(await p.locator('.fld', { hasText: 'Título principal' }).first().innerText()) && /0\/30/.test(await p.locator('.fld', { hasText: 'Título principal' }).first().innerText()));
await p.fill('[name=hero_titulo]', 'Más fuerza');
ok('Inicio: el contador sigue lo que se escribe', /10\/30/.test(await p.locator('.fld', { hasText: 'Título principal' }).first().innerText()));
ok('Inicio: no se puede pasar del máximo de letras', (await p.getAttribute('[name=hero_titulo]', 'maxlength')) === '30');
await p.locator('[data-orig=hero_titulo]').click();
ok('Inicio: "Volver al original" restaura el texto', (await p.inputValue('[name=hero_titulo]')) === 'Más energía');
await p.fill('[name=hero_titulo]', 'Más fuerza'); await p.fill('[name=hero_boton_1]', 'Pedí ya'); await p.fill('[name=hero_boton_2]', '');
ok('Inicio: el título del diálogo no cambia al escribir el primer campo', /Textos de Inicio/.test(await p.locator('#dialog-title').innerText()));
await p.click('#save-btn'); await p.waitForTimeout(600);
let r = await row(p, 'textos_inicio');
ok('guardar: se guardan los cambios y se conserva la identidad de la fila', r.data.hero_titulo === 'Más fuerza' && r.data.hero_boton_1 === 'Pedí ya' && r.data.slot === 'textos_inicio' && r.data.nombre === 'Textos de Inicio' && r.data.donde === 'Inicio');
ok('guardar: un campo vaciado no se guarda (el sitio usa el original)', !('hero_boton_2' in r.data) && r.data.hero_resaltado === 'para tu finde');
ok('guardar: avisa que ya está en la web', /Guardado/.test(await p.locator('#toast').innerText()));
ok('guardar: sigue habiendo cinco filas', (await p.evaluate(() => window.__db.items.filter(i => i.section === 'textos').length)) === 5);

// ── Cambios sin guardar ──
await p.locator('.admin-row .rt', { hasText: 'Textos del Catálogo' }).click(); await p.waitForTimeout(300);
await p.fill('[name=bajada]', 'Otra bajada'); await p.click('#close-dialog'); await p.waitForTimeout(250);
ok('cerrar con cambios pregunta si salir sin guardar', /¿Salir sin guardar\?/.test(await p.locator('dialog[open]').last().innerText()));
await p.keyboard.press('Escape'); await p.waitForTimeout(150);
await p.click('#cancel-dialog'); await p.waitForTimeout(250); await p.locator('dialog[open] button:has-text("Salir sin guardar")').click(); await p.waitForTimeout(250);
ok('salir sin guardar no cambia nada', (await row(p, 'textos_catalogo')).data.bajada !== 'Otra bajada');

// ── Términos y condiciones ──
await p.locator('.admin-row .rt', { hasText: 'Términos y condiciones' }).click(); await p.waitForTimeout(400);
const tyc = await p.inputValue('[name=texto]');
ok('Términos: trae el texto completo actual (13 secciones) y la explicación de cómo se escribe', (tyc.match(/^## /gm) || []).length === 13 && /Es un texto legal/.test(await dlg(p).innerText()) && (await p.locator('details.more summary', { hasText: 'Cómo se escribe' }).count()) === 1);
ok('Términos: el cuadro de texto es amplio', (await p.locator('[name=texto]').evaluate(e => e.getBoundingClientRect().height)) > 250);
await p.fill('[name=texto]', tyc + '\n## Sección nueva\nTexto nuevo.\n'); await p.click('#save-btn'); await p.waitForTimeout(400);
ok('Términos: al guardar pide una confirmación aparte, por ser un texto legal', /Términos y condiciones/.test(await p.locator('dialog[open]').last().innerText()) && /texto legal/.test(await p.locator('dialog[open]').last().innerText()));
await p.keyboard.press('Escape'); await p.waitForTimeout(250);
ok('Términos: si no confirmás, no se guarda', !(await row(p, 'textos_terminos')).data.texto.includes('Sección nueva'));
await p.click('#save-btn'); await p.waitForTimeout(300); await p.locator('dialog[open] button:has-text("Guardar y publicar")').click(); await p.waitForTimeout(600);
r = await row(p, 'textos_terminos');
const hoy = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
ok('Términos: confirmado, se guarda y la fecha de actualización pasa a ser la de hoy', r.data.texto.includes('Sección nueva') && r.data.actualizado === hoy, r.data.actualizado);
await p.locator('.admin-row .rt', { hasText: 'Términos y condiciones' }).click(); await p.waitForTimeout(300);
await p.fill('[name=actualizado]', '1 de marzo de 2027'); await p.click('#save-btn'); await p.waitForTimeout(500);
ok('Términos: si solo cambia la fecha no pide confirmación y respeta lo escrito', (await row(p, 'textos_terminos')).data.actualizado === '1 de marzo de 2027');

// ── Datos de contacto ──
await um('contacto')(p);
ok('contacto: portada en Ajustes con el número y el mail', /AJUSTES/.test(await p.locator('#view-kick').innerText()) && (await p.locator('.admin-row').count()) === 1 && /\+54 9 345 414-3901/.test(await p.locator('.admin-row').innerText()));
await p.locator('.admin-row .rt').click(); await p.waitForTimeout(400);
ok('contacto: explica que cambia en todo el sitio y muestra cómo se verá el número', /cambian en todo el sitio/.test(await dlg(p).innerText()) && /Se va a ver así: \+54 9 345 414-3901/.test(await dlg(p).innerText()));
await p.fill('[name=whatsapp]', 'abc'); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('contacto: un WhatsApp inválido muestra el motivo y no guarda', /entre 8 y 15 números/.test(await p.locator('#form-error').innerText()) && (await row(p, 'contacto')).data.whatsapp === '5493454143901');
await p.fill('[name=whatsapp]', '+54 9 11 2233-4455'); await p.fill('[name=email]', 'mal'); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('contacto: un mail inválido no guarda', /mail válido/.test(await p.locator('#form-error').innerText()));
await p.fill('[name=email]', 'hola@nuevamarca.com'); await p.fill('[name=instagram]', '@nueva marca'); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('contacto: un usuario de Instagram con espacios no guarda', /Instagram/.test(await p.locator('#form-error').innerText()));
await p.fill('[name=instagram]', '@nuevamarca'); await p.fill('[name=direccion]', 'Calle Falsa 123, Rosario'); await p.click('#save-btn'); await p.waitForTimeout(600);
r = await row(p, 'contacto');
ok('contacto: se guardan los datos limpios (WhatsApp solo con números, Instagram sin @)', r.data.whatsapp === '5491122334455' && r.data.email === 'hola@nuevamarca.com' && r.data.instagram === 'nuevamarca' && r.data.direccion === 'Calle Falsa 123, Rosario' && r.data.slot === 'contacto', JSON.stringify(r.data));
ok('contacto: sigue siendo una sola fila, sin opciones de eliminar', (await p.evaluate(() => window.__db.items.filter(i => i.section === 'contacto').length)) === 1 && (await p.locator('.admin-row .more-btn, #new-item:visible').count()) === 0);

// ── Aviso del sitio ──
await nav('aviso')(p); await p.waitForTimeout(400);
ok('aviso: una sola tarjeta, apagada, sin agregar ni eliminar', (await p.locator('.admin-row').count()) === 1 && /Oculto/.test(await p.locator('.admin-row .status').innerText()) && await p.locator('#new-item').isHidden() && (await p.locator('.admin-row .more-btn, .admin-row [data-drag]').count()) === 0);
ok('aviso: la portada dice que hoy no se muestra', /No/.test(await p.locator('#view-kpis').innerText()));
await p.locator('.admin-row .rt').click(); await p.waitForTimeout(400);
const t = await dlg(p).innerText();
ok('aviso: el formulario explica para qué sirve, con ejemplos y la diferencia con Promociones', /¿Para qué sirve\?/.test(t) && /Hoy atendemos hasta las 18/.test(t) && /No es una promoción/.test(t));
ok('aviso: tiene vista previa en vivo', (await p.locator('.av-prev .av-t').innerText()) === 'Acá va tu mensaje');
await p.fill('[name=texto]', 'Envío gratis este finde'); await p.fill('[name=boton_texto]', 'Ver catálogo');
ok('aviso: la vista previa sigue el mensaje y muestra el botón cuando hay destino', (await p.locator('.av-prev .av-t').innerText()) === 'Envío gratis este finde' && await p.locator('.av-prev .av-b').isVisible() && (await p.locator('.av-prev .av-b').innerText()) === 'Ver catálogo');
await p.selectOption('[name=destino]', ''); 
ok('aviso: sin destino el botón no se muestra', await p.locator('.av-prev .av-b').isHidden());
await p.selectOption('[name=destino]', 'catalogo'); await p.fill('[name=boton_texto]', ''); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('aviso: un destino sin texto de botón da error claro', /texto del botón/.test(await p.locator('#form-error').innerText()));
await p.fill('[name=texto]', ''); await p.fill('[name=boton_texto]', 'Ver'); await p.locator('.sw[name=__active]').check(); await p.click('#save-btn'); await p.waitForTimeout(250);
ok('aviso: encendido sin mensaje da error claro', /Escribí el mensaje/.test(await p.locator('#form-error').innerText()));
ok('aviso: tiene "Programar publicación" para elegir desde y hasta cuándo', (await p.locator('details.more summary', { hasText: 'Programar publicación' }).count()) === 1 && (await p.locator('[name=publicar_desde]').count()) === 1);
await p.fill('[name=texto]', 'Envío gratis este finde'); await p.click('#save-btn'); await p.waitForTimeout(600);
r = await row(p, 'aviso');
ok('aviso: se guarda encendido y conserva su identidad', r.active === true && r.data.texto === 'Envío gratis este finde' && r.data.boton_texto === 'Ver' && r.data.destino === 'catalogo' && r.data.slot === 'aviso');
ok('aviso: la lista muestra el mensaje y el estado "Visible"', /Envío gratis este finde/.test(await p.locator('.admin-row').innerText()) && /Visible/.test(await p.locator('.admin-row .status').innerText()));
await p.click('[data-a=toggle]'); await p.waitForTimeout(400);
ok('aviso: se apaga con un toque y se puede deshacer', !(await row(p, 'aviso')).active && (await p.locator('#toast button').innerText()) === 'Deshacer');
ok('sin errores de JavaScript', errs.length === 0, errs.join(' | '));
await p.close();

// ── Editor: puede editar textos, contacto y aviso ──
({ p, errs } = await open({ width: 1440, height: 1000 }, mkCfg('editor')));
await p.click('#um-btn');
ok('editor: ve "Datos de contacto" pero no Equipo ni Mi plan', (await p.locator('#um-menu [data-um=contacto]').count()) === 1 && (await p.locator('#um-menu [data-um=team], #um-menu [data-um=plan]').count()) === 0);
await p.keyboard.press('Escape'); await nav('textos')(p); await p.waitForTimeout(300);
await p.locator('.admin-row .rt', { hasText: 'Textos de Eventos' }).click(); await p.waitForTimeout(300); await p.fill('[name=titulo]', 'Vení al'); await p.click('#save-btn'); await p.waitForTimeout(500);
ok('editor: puede guardar textos', (await row(p, 'textos_eventos')).data.titulo === 'Vení al');
await p.close();

// ── Celular ──
({ p, errs } = await open({ width: 390, height: 844 }, mkCfg()));
await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250);
const labels = (await p.locator('#more-sheet .mg button').allTextContents()).map(x => x.trim());
ok('celular: "Más" ofrece Textos del sitio, Aviso del sitio y Datos de contacto', ['Textos del sitio', 'Aviso del sitio', 'Datos de contacto'].every(l => labels.some(x => x.startsWith(l))), labels.join(', '));
await p.locator('#more-sheet [data-view=textos]').click(); await p.waitForTimeout(400);
await p.locator('.admin-row .rt', { hasText: 'Textos de Inicio' }).click(); await p.waitForTimeout(400);
ok('celular: el formulario de textos cabe sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector('#fields').scrollWidth > document.querySelector('#fields').clientWidth + 1)));
await p.close();

// ── Accesibilidad ──
if (AXE) for (const theme of ['light', 'dark']) for (const [view, how] of [['textos', async p => { await nav('textos')(p); await p.waitForTimeout(300); await p.locator('.admin-row .rt').first().click(); await p.waitForTimeout(400); }], ['aviso', async p => { await nav('aviso')(p); await p.waitForTimeout(300); await p.locator('.admin-row .rt').click(); await p.waitForTimeout(400); }], ['contacto', async p => { await um('contacto')(p); await p.locator('.admin-row .rt').click(); await p.waitForTimeout(400); }]]) {
  ({ p } = await open({ width: 1440, height: 1100 }, mkCfg(), theme)); await how(p);
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document.querySelector('#item-dialog'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target.join(' ').slice(0, 70)));
  ok(`axe · formulario de ${view} (${theme === 'light' ? 'claro' : 'oscuro'}) sin violaciones`, v.length === 0, v.join(' | '));
  await p.close();
}
await browser.close();
