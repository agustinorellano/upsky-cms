// Prueba de Piezas para redes: elegir tipo, formato y estilo, textos que se completan solos, vista previa en canvas, descarga del PNG y texto del epígrafe.
// Con una base simulada. Ejecutar: node tests/panel-redes.test.mjs   (usa el Playwright instalado)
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





const mkCfg = (rows) => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'admin', name: 'Yo', is_support: false }], item_history: [], newsletter_subscribers: [], health_checks: [], app_errors: [], marketing_links: [], billing_subscriptions: [], billing_payments: [], push_scheduled: [],
  items: rows }, rpc: {} });
const ROWS = [
  { id: 'pr1', section: 'promos', position: 0, active: true, created_at: '2026-12-01', data: { nombre: 'Verano en pack', descuento: 20, texto: 'Llevate el pack x6 con descuento', ocultar_desde: '2026-12-20T15:00:00Z', imagen_1: 'https://upsky-cms.test/bottle.webp' } },
  { id: 'pr2', section: 'promos', position: 1, active: true, created_at: '2026-12-01', data: { nombre: 'Promo sin foto', descuento: 10, texto: 'Solo texto' } },
  { id: 'ev1', section: 'eventos', position: 0, active: true, created_at: '2026-12-01', data: { nombre: 'Degustación en el centro', fecha: '2026-12-14', hora: '18:00', lugar: 'Plaza San Martín' } },
  { id: 'pd1', section: 'productos', position: 0, active: true, created_at: '2026-12-01', data: { nombre: 'Pack x6 UP SKY', tipo: 'Pack', precio: 14500, descripcion: 'Seis botellas de 355 cc', imagen_1: 'https://upsky-cms.test/bottle.webp', imagen_2: 'https://upsky-cms.test/bottle.webp' } },
  { id: 'pd2', section: 'productos', position: 1, active: true, created_at: '2026-12-01', data: { nombre: 'Foto de Drive', tipo: 'Vaso', precio: 3000, imagen_1: 'https://drive.google.com/file/d/ABC123/view' } }];

const browser = await chromium.launch();
const FISH = await (async () => { const pg = await browser.newPage(); const b64 = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 600, 800); g.save(); g.beginPath(); g.ellipse(300, 400, 330, 430, 0, 0, Math.PI * 2); g.clip(); g.fillStyle = '#10b010'; g.fillRect(0, 0, 600, 800); g.restore(); return c.toDataURL('image/png').split(',')[1]; }); await pg.close(); return Buffer.from(b64, 'base64'); })();
async function open(vp, rows, theme) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] }); await ctx.addInitScript((t) => { try { localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); if (t) localStorage.setItem('upsky-cms-theme', t); } catch (e) {} }, theme || '');
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('https://drive.google.com/**', r => r.abort());
  await p.route('https://www.upsky.com.ar/assets/**', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png', body: FISH }));
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(mkCfg(rows)) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  return { p, errs, ctx };
}
const goR = async p => { await p.evaluate(() => document.querySelector('#nav [data-view=redes]').click()); await p.waitForSelector('#rd-cv', { state: 'attached' }); await p.waitForTimeout(900); };
const size = p => p.evaluate(() => { const c = document.querySelector('#rd-cv'); return [c.width, c.height]; });
const px = (p, fx, fy) => p.evaluate(([a, b]) => { const c = document.querySelector('#rd-cv'); const d = c.getContext('2d').getImageData(Math.round(c.width * a), Math.round(c.height * b), 1, 1).data; return [d[0], d[1], d[2]]; }, [fx, fy]);
const val = (p, k) => p.inputValue(`[data-rdf=${k}]`);
const click = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);

{
  const v = await open({ width: 1360, height: 1000 }, ROWS); const p = v.p;
  const nav = await p.locator('#ng-marketing .admin-nav').allInnerTexts();
  ok('el menú de Marketing tiene "Piezas para redes"', nav.some(t => /^Piezas para redes/.test(t)), nav.join('|'));
  await goR(p);
  ok('abre la pantalla y no la lista', await p.locator('#redview').isVisible() && !(await p.locator('#section-view').isVisible()));
  ok('arranca en Promoción, Cuadrado y Oscuro (1080×1080)', (await p.locator('[data-rd-tpl=promo]').getAttribute('aria-pressed')) === 'true' && (await size(p)).join('x') === '1080x1080' && (await p.locator('[data-rd-style=oscuro]').getAttribute('aria-pressed')) === 'true');
  ok('los textos se completan solos con la primera promoción', (await val(p, 'title')) === 'Verano en pack' && (await val(p, 'big')) === '-20%' && (await val(p, 'sub')) === 'Llevate el pack x6 con descuento' && (await val(p, 'tag')) === 'PROMO' && /^Hasta el \d+ dic 2026$/.test(await val(p, 'foot')), await val(p, 'foot'));
  ok('el estilo oscuro tiene fondo oscuro (abajo, donde va el texto)', (await px(p, 0.05, 0.97)).every(c => c < 60), (await px(p, 0.05, 0.97)).join(','));
  // formatos
  await p.locator('[data-rd-fmt=vertical]').click(); await p.waitForTimeout(500); ok('Vertical = 1080×1350', (await size(p)).join('x') === '1080x1350');
  await p.locator('[data-rd-fmt=historia]').click(); await p.waitForTimeout(500); ok('Historia = 1080×1920', (await size(p)).join('x') === '1080x1920');
  await p.locator('[data-rd-fmt=cuadrado]').click(); await p.waitForTimeout(400);
  // estilo claro
  await p.locator('[data-rd-style=claro]').click(); await p.waitForTimeout(500);
  ok('el estilo claro tiene fondo claro (abajo, donde va el texto)', (await px(p, 0.05, 0.97)).every(c => c > 200), (await px(p, 0.05, 0.97)).join(','));
  // la foto se dibuja (el centro de la foto no es el fondo)
  const ph = await px(p, 0.5, 0.3); ok('la foto de la promo se dibuja en la placa', Math.abs(ph[0] - 253) > 8 || Math.abs(ph[1] - 236) > 8, ph.join(','));
  // texto: se retoca, la vista previa y el epígrafe cambian
  await p.locator('[data-rdf=title]').fill('Súper verano'); await p.locator('[data-rdf=big]').fill('-35%'); await p.waitForTimeout(500);
  await p.locator('[data-rd=copy]').click(); await p.waitForTimeout(300);
  const cap = await p.evaluate(() => navigator.clipboard.readText());
  ok('el epígrafe copiado lleva el título, el destacado, la web y los hashtags', /Súper verano · -35%/.test(cap) && /upsky\.com\.ar/.test(cap) && /#UPSKY/.test(cap), cap.replace(/\n/g, ' / '));
  ok('lo que se escribió no cambia la promoción guardada', (await p.evaluate(() => window.__db.items.find(i => i.id === 'pr1').data.nombre)) === 'Verano en pack');
  // consejos de la placa y estructura del epígrafe
  await p.locator('[data-rdf=title]').fill('Uno dos tres cuatro cinco seis siete ocho nueve'); await p.locator('[data-rdf=sub]').fill('uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis'); await p.locator('[data-rdf=foot]').fill(''); await p.waitForTimeout(300);
  const tips = await p.locator('#rd-tip').innerText();
  ok('avisa si el título tiene más de 8 palabras, el texto más de 15 o falta el botón de abajo', /título tiene 9 palabras/.test(tips) && /texto tiene 16 palabras/.test(tips) && /botón de abajo/.test(tips), tips.replace(/\n/g, ' | '));
  await p.locator('[data-rdf=title]').fill('Súper verano'); await p.locator('[data-rdf=sub]').fill('Llevate el pack'); await p.locator('[data-rdf=foot]').fill('Pedí por WhatsApp'); await p.waitForTimeout(300);
  ok('con textos cortos y botón no muestra consejos', await p.locator('#rd-tip').isHidden());
  await p.locator('[data-rd=copy]').click(); await p.waitForTimeout(300); const cap2 = await p.evaluate(() => navigator.clipboard.readText()), parts = cap2.split('\n\n');
  ok('el epígrafe tiene: gancho, cuerpo, pedido concreto con la web, y entre 3 y 5 hashtags', parts.length === 4 && /Súper verano/.test(parts[0]) && /Llevate el pack/.test(parts[1]) && /Pedí por WhatsApp · upsky\.com\.ar/.test(parts[2]) && parts[3].split(' ').length >= 3 && parts[3].split(' ').length <= 5 && /#Promo/.test(parts[3]), cap2.replace(/\n/g, ' / '));
  // límites
  await p.locator('[data-rdf=tag]').fill('x'.repeat(60)); ok('los campos tienen un máximo de caracteres', (await val(p, 'tag')).length === 18);
  // descarga
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-rd=download]').click()]);
  const file = await dl.path(); const buf = fs.readFileSync(file);
  ok('descarga un PNG de verdad con nombre claro', buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a' && /^placa-promo-super-verano-cuadrado\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  // elegir otra promoción y volver a completar
  await p.locator('#rd-src').selectOption('pr2'); await p.waitForTimeout(500);
  ok('al elegir otra promo se vuelve a completar', (await val(p, 'title')) === 'Promo sin foto' && (await val(p, 'big')) === '-10%');
  ok('una promo sin foto no ofrece "Mostrar la foto"', (await p.locator('#rd-photo').count()) === 0);
  // evento
  await p.locator('[data-rd-tpl=evento]').click(); await p.waitForTimeout(500);
  ok('evento: fecha grande, nombre y lugar/hora', (await val(p, 'big')) === '14 DIC' && (await val(p, 'title')) === 'Degustación en el centro' && (await val(p, 'sub')) === '18:00 h · Plaza San Martín' && (await val(p, 'tag')) === 'EVENTO');
  // producto con dos fotos
  await p.locator('[data-rd-tpl=producto]').click(); await p.waitForTimeout(500);
  ok('producto: nombre y descripción, y SIN precio por defecto', (await val(p, 'big')) === '' && (await val(p, 'title')) === 'Pack x6 UP SKY' && /355 cc/.test(await val(p, 'sub')) && (await p.locator('#rd-price').isChecked()) === false);
  await p.locator('#rd-price').check(); await p.waitForTimeout(500);
  ok('al tildar "Mostrar el precio" aparece el precio como destacado', (await val(p, 'big')) === '$14.500');
  await p.locator('#rd-price').uncheck(); await p.waitForTimeout(400); ok('y al destildarlo vuelve a salir sin precio', (await val(p, 'big')) === '');
  await p.locator('#rd-price').check(); await p.waitForTimeout(300);
  ok('con dos fotos se puede elegir cuál', (await p.locator('[data-rd-pi]').count()) === 2);
  await p.locator('#rd-photo').uncheck(); await p.waitForTimeout(500);
  const np = await px(p, 0.5, 0.3); ok('sin foto la placa se arma igual con el texto', (await p.locator('[data-rd-pi]').count()) === 0 && np.every(c => c > 200));
  // foto de Drive: no se puede usar → avisa
  await p.locator('#rd-src').selectOption('pd2'); await p.waitForTimeout(300); await p.locator('#rd-photo').check(); await p.waitForTimeout(800);
  ok('una foto de Drive no se puede incluir: avisa y la placa se arma sin foto', await p.locator('#rd-note').isVisible() && /Drive/.test(await p.locator('#rd-note').innerText()));
  await p.locator('#rd-photo').uncheck(); await p.waitForTimeout(500);
  ok('sin la foto el aviso desaparece', await p.locator('#rd-note').isHidden());
  // frase
  await p.locator('[data-rd-tpl=otro]').click(); await p.waitForTimeout(500);
  ok('otro: título de ejemplo, sin etiqueta (el logo de la cuenta ya está en Instagram), sin elegir nada, y se arma', (await val(p, 'title')) === 'Más energía para tu día' && (await val(p, 'tag')) === '' && (await p.locator('#rd-src').count()) === 0 && (await size(p)).join('x') === '1080x1080');
  // recordar formato y estilo
  await p.locator('[data-rd-fmt=historia]').click(); await p.locator('[data-rd-style=oscuro]').click(); await p.waitForTimeout(300);
  await p.reload(); await p.waitForSelector('#app:not([hidden])'); await p.waitForTimeout(500); await goR(p);
  ok('recuerda el formato y el estilo elegidos', (await size(p)).join('x') === '1080x1920' && (await p.locator('[data-rd-style=oscuro]').getAttribute('aria-pressed')) === 'true');
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#redview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad: sin problemas', !a.length, a.join(' ') + ' ' + JSON.stringify(await p.evaluate(async () => (await axe.run('#redview', { runOnly: ['color-contrast'] })).violations.flatMap(x => x.nodes.map(n => n.target.join(' ') + ' ' + (n.any[0] && n.any[0].message))))));  }
  ok('sin errores de JS', !v.errs.length, v.errs.join('|')); await v.ctx.close();
}
// Mockup, logo, "Otro", fotos propias y foto completa
{
  const PNG = (w, h, rgb) => { const c = []; return null; };
  const v = await open({ width: 1360, height: 1000 }, ROWS); const p = v.p; await goR(p);
  ok('por defecto se ve la placa sola, con la imagen a la vista y el mockup escondido', await p.locator('#rd-cv').isVisible() && await p.locator('#rd-mock').isHidden() && (await p.locator('[data-rd-view=placa]').getAttribute('aria-pressed')) === 'true');
  await p.locator('[data-rd-view=mockup]').click(); await p.waitForTimeout(600);
  ok('al elegir "En Instagram" se ve un posteo con el nombre de la cuenta, me gusta y el epígrafe', await p.locator('#rd-mock').isVisible() && await p.locator('#rd-mock .ig-post .ig-img').isVisible() && /upsky/.test(await p.locator('#rd-mock .ig-head').innerText()) && /Me gusta/.test(await p.locator('#rd-mock').innerText()) && /Verano en pack/.test(await p.locator('#rd-mock .ig-cap').innerText()));
  ok('con el mockup, la placa sola queda escondida (pero se sigue armando para descargar)', await p.locator('#rd-cv').isHidden() && (await size(p)).join('x') === '1080x1080');
  ok('el posteo cuadrado tiene proporción 1:1', await p.evaluate(() => { const i = document.querySelector('#rd-mock .ig-img'); return Math.abs(i.clientWidth - i.clientHeight) < 3; }));
  await p.locator('[data-rd-fmt=vertical]').click(); await p.waitForTimeout(500);
  ok('el vertical tiene proporción 4:5', await p.evaluate(() => { const i = document.querySelector('#rd-mock .ig-img'); return Math.abs(i.clientHeight / i.clientWidth - 1.25) < 0.03; }));
  await p.locator('[data-rd-fmt=historia]').click(); await p.waitForTimeout(500);
  ok('la historia se ve dentro de un celular con "Enviar mensaje"', await p.locator('#rd-mock .ig-phone').isVisible() && /Enviar mensaje/.test(await p.locator('#rd-mock').innerText()) && (await p.locator('#rd-mock .ig-post').count()) === 0);
  await p.locator('[data-rd-view=placa]').click(); await p.waitForTimeout(400);
  ok('"Placa sola" vuelve a mostrar la imagen y esconde el mockup', await p.locator('#rd-cv').isVisible() && await p.locator('#rd-mock').isHidden());
  await p.locator('[data-rd-fmt=cuadrado]').click(); await p.waitForTimeout(400);
  // logo: apagado por defecto
  ok('el logo de UP SKY arranca apagado', (await p.locator('#rd-logo').isChecked()) === false);
  const nologo = await px(p, 0.12, 0.1); await p.locator('#rd-logo').check(); await p.waitForTimeout(500); const withlogo = await px(p, 0.12, 0.1);
  ok('al prenderlo, el logo aparece arriba a la izquierda', nologo.join() !== withlogo.join(), nologo.join() + ' → ' + withlogo.join());
  await p.locator('#rd-logo').uncheck(); await p.waitForTimeout(300);
  // fotos propias
  await p.locator('[data-rd-tpl=otro]').click(); await p.waitForTimeout(500);
  const png = (await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#00aa00'; g.fillRect(0, 0, 300, 600); return c.toDataURL('image/png').split(',')[1]; }));
  await p.setInputFiles('#rd-up', { name: 'mi-foto.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await p.waitForTimeout(900);
  ok('se puede subir una foto propia y aparece como "Mi foto 1"', /Mi foto 1/.test(await p.locator('#redview').innerText()) || (await p.locator('#rd-photo').isChecked()));
  const mid = await px(p, 0.5, 0.3);
  ok('la foto subida se dibuja en la placa (verde)', mid[1] > 120 && mid[0] < 60, mid.join(','));
  ok('la foto propia no se guardó en ningún lado', (await p.evaluate(() => JSON.stringify(window.__db.items).includes('mi-foto') || JSON.stringify(window.__db.items).includes('blob:'))) === false);
  // foto completa vs llenar: la imagen es vertical (1:2), así que "completa" deja el borde izquierdo con el fondo y "llenar" lo cubre
  ok('por defecto la foto es el fondo de la placa ("Fondo")', (await p.locator('[data-rd-fit=fondo]').getAttribute('aria-pressed')) === 'true');
  const bgTop = await px(p, 0.5, 0.2), bgEdge = await px(p, 0.02, 0.2);
  ok('"Fondo": la foto se funde con la placa y los bordes se llenan con la misma foto desenfocada (verde, no el fondo negro)', bgTop[1] > 100 && bgEdge[1] > 60, bgTop.join() + ' / ' + bgEdge.join());
  const bgText = await px(p, 0.5, 0.97);
  ok('"Fondo": abajo se oscurece para poder leer el texto', bgText.every(c => c < 70), bgText.join());
  await p.locator('[data-rd-fit=completa]').click(); await p.waitForTimeout(600); const edgeCard = await px(p, 0.08, 0.3);
  await p.locator('[data-rd-fit=cubrir]').click(); await p.waitForTimeout(600); const edgeCover = await px(p, 0.08, 0.3);
  ok('"Tarjeta" deja la imagen entera en un recuadro y "Cubrir todo" la estira hasta los bordes', edgeCard[1] < 120 && edgeCover[1] > 120 && (await p.locator('[data-rd-fit=cubrir]').getAttribute('aria-pressed')) === 'true', edgeCard.join() + ' / ' + edgeCover.join());
  await p.locator('[data-rd-fit=fondo]').click(); await p.waitForTimeout(500);
  await p.locator('[data-rd=clear]').click(); await p.waitForTimeout(400);
  ok('"Quitar las que subí" las saca', (await p.locator('#rd-photo').count()) === 0 && /Subir una foto/.test(await p.locator('#redview').innerText()));
  await p.setInputFiles('#rd-up', { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') }); await p.waitForTimeout(400);
  ok('un archivo que no es imagen no se acepta y avisa', /Elegí imágenes/.test(await p.locator('#toast').innerText()));
  await v.ctx.close();
}
// Fotos de la marca y encuadre
{
  const v = await open({ width: 1360, height: 1000 }, ROWS); const p = v.p; await goR(p); await p.locator('[data-rd-view=placa]').click(); await p.waitForTimeout(300);
  ok('hay una galería de fotos de la marca para usar sin subirlas', (await p.locator('[data-rd-brand]').count()) >= 10 && (await p.locator('[data-rd-brand="publi-chica-botella.webp"]').count()) === 1);
  ok('cada foto de la galería tiene un nombre para lectores de pantalla', (await p.locator('[data-rd-brand="publi-chica-botella.webp"]').getAttribute('aria-label')) === 'Usar la foto: Chica con la botella');
  await p.locator('[data-rd-tpl=otro]').click(); await p.waitForTimeout(400);
  await p.locator('[data-rd-fmt=vertical]').click(); await p.waitForTimeout(300);
  await p.locator('[data-rd-brand="publi-chica-botella.webp"]').click(); await p.waitForTimeout(1000);
  ok('al elegir una foto de personas se usa a pantalla completa ("Cubrir todo") y queda marcada', (await p.locator('[data-rd-fit=cubrir]').getAttribute('aria-pressed')) === 'true' && (await p.locator('[data-rd-brand="publi-chica-botella.webp"]').getAttribute('aria-pressed')) === 'true' && /Mi foto 1|Foto/.test(await p.locator('#redview').innerText()));
  const corner = await px(p, 0.01, 0.01);
  ok('una foto tipo ojo de pez muestra sus esquinas negras…', corner.every(c => c < 40), corner.join());
  await p.locator('[data-rd-zoom="1.45"]').click(); await p.waitForTimeout(900);
  const corner2 = await px(p, 0.01, 0.01);
  ok('…y "Acercar más" las saca (recorta el borde)', corner2[1] > 60 && (await p.locator('[data-rd-zoom="1.45"]').getAttribute('aria-pressed')) === 'true', corner2.join());
  await p.locator('[data-rd-brand="tt-scene-pink.jpg"]').click(); await p.waitForTimeout(800);
  ok('una foto de estudio vuelve al modo "Fondo" (entera) y el encuadre vuelve a normal', (await p.locator('[data-rd-fit=fondo]').getAttribute('aria-pressed')) === 'true' && (await p.locator('[data-rd-zoom="1"]').getAttribute('aria-pressed')) === 'true');
  await p.locator('[data-rd=clear]').click(); await p.waitForTimeout(400);
  ok('"Quitar las que subí" también saca las de la galería', (await p.locator('[data-rd-brand][aria-pressed=true]').count()) === 0 && (await p.locator('#rd-photo').count()) === 0);
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#redview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad con la galería: sin problemas', !a.length, a.join(' ')); }
  ok('sin errores de JS', !v.errs.length, v.errs.join('|')); await v.ctx.close();
}
// nada cargado
{
  const v = await open({ width: 1360, height: 1000 }, []); const p = v.p; await goR(p);
  ok('sin promociones cargadas lo explica y deja escribir a mano', /No hay promocións? cargados|No hay promociones cargad/i.test(await p.locator('#redview').innerText()) || /cargados todavía/.test(await p.locator('#redview').innerText()));
  await p.locator('[data-rdf=title]').fill('Hola'); await p.waitForTimeout(400);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-rd=download]').click()]);
  ok('igual se puede descargar una placa escrita a mano', /^placa-promo-hola-cuadrado\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await v.ctx.close();
}
// tema oscuro del panel y celular
{
  const v = await open({ width: 1360, height: 1000 }, ROWS, 'dark'); const p = v.p; await goR(p);
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#redview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad (panel oscuro): sin problemas', !a.length, a.join(' ')); }
  await v.ctx.close();
}
{
  const v = await open({ width: 390, height: 844 }, ROWS); const p = v.p;
  await p.locator('#bnav [data-more]').click(); await p.waitForTimeout(250); await p.locator('#more-sheet [data-view=redes]').click(); await p.waitForSelector('#rd-cv', { state: 'attached' }); await p.waitForTimeout(800);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok('celular: se ve la vista previa y no se desborda', await p.locator('#rd-cv').isVisible() && ov <= 1, ov);
  if (AXE) { await p.addScriptTag({ content: AXE }); const a = await p.evaluate(async () => (await axe.run('#redview', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length)); ok('accesibilidad (celular): sin problemas', !a.length, a.join(' ')); }
  await v.ctx.close();
}
await browser.close();
