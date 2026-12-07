// Prueba de Marketing → Links y QR con una base simulada. Incluye decodificar el QR descargado para comprobar
// que apunta al link correcto (necesita el paquete "jsqr" solo para esa comprobación; si no está, se omite).
// Ejecutar: NODE_PATH=<carpeta con jsqr y playwright> node tests/panel-links.test.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
let jsqr = null; try { jsqr = fs.readFileSync(require.resolve('jsqr'), 'utf8'); } catch { console.log('AVISO jsqr no está instalado: se omite la lectura del QR'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = (n, c, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + n, x); if (!c) process.exitCode = 1; };

const FAKE = (cfg) => `(function(){
  const cfg = ${JSON.stringify(cfg)}; const calls = (window.__calls = []); let seq = 0;
  const mk = (table) => { const st = { table, filters: {}, op: 'select', payload: null };
    const b = new Proxy(function(){}, { get(t, k) {
      if (k === 'then') return (res, rej) => Promise.resolve(run(st)).then(res, rej);
      if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve(run(st, true));
      if (k === 'insert' || k === 'update' || k === 'upsert' || k === 'delete') return (p) => { st.op = k; st.payload = p; return b; };
      if (k === 'eq') return (c, v) => { st.filters[c] = v; return b; };
      if (k === 'select') return (c, o) => { st.opts = o; return b; };
      return () => b; } }); return b; };
  function run(st, one) {
    calls.push([st.table, st.op, JSON.stringify(st.filters), JSON.stringify(st.payload)]);
    const rows = cfg.tables[st.table] || (cfg.tables[st.table] = []);
    if (st.op === 'insert') { if (cfg.dupFirst && !cfg.__dup) { cfg.__dup = 1; return { data: null, error: { message: 'duplicate key value violates unique constraint' } }; }
      const row = { id: 'lnk-' + (++seq), created_at: new Date().toISOString(), archived: false, ...st.payload }; rows.unshift(row); return { data: JSON.parse(JSON.stringify(row)), error: null }; }
    const hit = rows.filter(r => Object.entries(st.filters).every(([k, v]) => r[k] === v));
    if (st.op === 'update') { hit.forEach(r => Object.assign(r, st.payload)); return { data: null, error: null }; }
    if (st.op === 'delete') { cfg.tables[st.table] = rows.filter(r => !hit.includes(r)); return { data: null, error: null }; }
    if (st.opts && st.opts.head) return { data: null, error: null, count: hit.length };
    const cp = x => JSON.parse(JSON.stringify(x)); return one ? { data: hit[0] ? cp(hit[0]) : null, error: null } : { data: cp(hit), error: null }; }
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { email: cfg.email }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }), signOut: async () => ({}), getUser: async () => ({ data: { user: { email: cfg.email } } }) },
    from: mk, rpc: async (n, a) => { calls.push(['rpc', n, JSON.stringify(a)]); return { data: (cfg.rpc || {})[n] ?? null, error: null }; },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }) }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) } }) };
})();`;

const PID = '3f2c1a9e-0000-4000-8000-00000000aaaa', EID = '9b7d5e21-0000-4000-8000-00000000bbbb';
const baseCfg = (extra = {}) => ({ email: 'x@up.com', tables: {
  team_members: [{ email: 'x@up.com', role: 'editor', name: 'X', is_support: false }],
  items: [{ id: PID, section: 'productos', active: true, position: 1, created_at: '2026-11-01', data: { nombre: 'Pack Energía x6', presentacion: '6 botellas', tipo: 'Pack', precio: 9000 } },
          { id: EID, section: 'eventos', active: true, position: 1, created_at: '2026-11-01', data: { nombre: 'Noche UP SKY', fecha: '2026-12-20', hora: '22:00', lugar: 'Gualeguaychú' } }],
  marketing_links: [], ...(extra.tables || {}) },
  rpc: { links_stats: [], ...(extra.rpc || {}) }, dupFirst: extra.dupFirst });
const browser = await chromium.launch();
async function open(cfg, vp = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }); await ctx.addInitScript(() => { try { if (!localStorage.getItem('upsky-cms-nav-v1')) localStorage.setItem('upsky-cms-nav-v1', '{"closed":{}}'); } catch (e) {} }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  // El panel se sirve como una web (no como archivo local) para que el logo sea del mismo origen, igual que en producción.
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
  await p.route('https://upsky-cms.test/**', r => { const u = new URL(r.request().url()); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); fs.existsSync(f) ? r.fulfill({ contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto('https://upsky-cms.test/'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#nav [data-view=links]').click()); await p.waitForTimeout(500);
  return { p, errs };
}
const calls = (p) => p.evaluate(() => window.__calls);
const insertOf = async (p) => { const c = (await calls(p)).filter(x => x[0] === 'marketing_links' && x[1] === 'insert').pop(); return c ? JSON.parse(c[3]) : null; };
async function decode(p, buf) { // lee el QR de una imagen PNG
  if (!jsqr) return null;
  await p.addScriptTag({ content: jsqr });
  return p.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height); const r = jsQR(d.data, d.width, d.height); return r && r.data; }, buf.toString('base64'));
}

// 1) Producto en Instagram
let { p, errs } = await open(baseCfg());
ok('arranca sin errores de JavaScript y el editor puede entrar', errs.length === 0 && (await p.textContent('#linksview')).includes('Nuevo link'), errs.join(' | '));
await p.click('[data-ml-kind=producto]');
ok('al elegir producto lista los productos visibles', (await p.textContent('#ml-ref')).includes('Pack Energía x6'));
await p.click('[data-ml-ch=instagram]'); await p.click('[data-ml-create]'); await p.waitForTimeout(500);
const i1 = await insertOf(p);
ok('guarda tipo, destino, canal y campaña', i1 && i1.kind === 'producto' && i1.ref === PID && i1.channel === 'instagram' && /^pack-energia-x6-instagram-[a-z0-9]{4}$/.test(i1.campaign), JSON.stringify(i1));
ok('la dirección del producto es /p/<nombre>-<id>, igual que la del sitio', i1 && i1.path === `/p/pack-energia-x6-${PID}`, i1 && i1.path);
const url1 = await p.inputValue('.ml-res input');
ok('el link tiene base, etiquetas y destino', url1 === `https://www.upsky.com.ar/p/pack-energia-x6-${PID}?utm_source=instagram&utm_campaign=${i1.campaign}`, url1);
await p.waitForSelector('.ml-res .ml-qr canvas'); ok('se ve el QR', (await p.$$('.ml-res .ml-qr canvas')).length === 1);
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-png]')]);
const png = fs.readFileSync(await dl.path());
ok('el PNG descargado es una imagen válida', png.length > 1000 && png.slice(1, 4).toString() === 'PNG', dl.suggestedFilename());
const read = await decode(p, png);
if (jsqr) ok('el QR descargado, al escanearlo, da exactamente el link', read === url1, String(read));
const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-svg]')]);
ok('el SVG descargado es un SVG con su QR', fs.readFileSync(await dl2.path(), 'utf8').startsWith('<svg') && dl2.suggestedFilename().endsWith('.svg'));
ok('queda guardado en "Tus links"', (await p.textContent('#linksview')).includes('Pack Energía x6 · Instagram') && (await p.textContent('#linksview')).includes('Todavía sin visitas'));
await p.screenshot({ path: path.join(root, 'tests', 'links-desktop.png'), fullPage: true });
await p.close();

// 2) Evento (el # va al final, después de las etiquetas) y sección del sitio con ancla
({ p } = await open(baseCfg()));
await p.click('[data-ml-kind=evento]'); await p.click('[data-ml-ch=newsletter]'); await p.fill('#ml-name', 'Mail de diciembre'); await p.click('[data-ml-create]'); await p.waitForTimeout(400);
const i2 = await insertOf(p), u2 = await p.inputValue('.ml-res input');
ok('evento: ruta con el id y nombre propio', i2.kind === 'evento' && i2.path === `/evento.html#${EID}` && i2.name === 'Mail de diciembre' && /^mail-de-diciembre-[a-z0-9]{4}$/.test(i2.campaign), JSON.stringify(i2));
ok('evento: las etiquetas van antes del #', u2 === `https://www.upsky.com.ar/evento.html?utm_source=newsletter&utm_campaign=${i2.campaign}#${EID}`, u2);
await p.click('[data-ml-kind=pagina]'); await p.selectOption('#ml-ref', 'comunidad'); await p.click('[data-ml-ch=qr]'); await p.click('[data-ml-create]'); await p.waitForTimeout(400);
const u3 = await p.inputValue('.ml-res input');
ok('sección con ancla (Comunidad) y canal QR impreso', u3.startsWith('https://www.upsky.com.ar/?utm_source=qr&utm_campaign=') && u3.endsWith('#lifestyle'), u3);
await p.close();

// 3) Canal "Otro": pide el nombre y lo limpia
({ p } = await open(baseCfg()));
await p.click('[data-ml-ch=otro]'); await p.click('[data-ml-create]'); await p.waitForTimeout(200);
ok('"Otro" sin nombre no crea nada y avisa', (await p.textContent('#linksview')).includes('Escribí el nombre del canal') && !(await insertOf(p)));
await p.fill('#ml-other', 'Radio FM 98.5'); await p.click('[data-ml-create]'); await p.waitForTimeout(400);
ok('"Otro" se guarda como etiqueta limpia', (await insertOf(p)).channel === 'radio-fm-98-5');
await p.close();

// 4) Código repetido: reintenta con otro
({ p } = await open(baseCfg({ dupFirst: true })));
await p.click('[data-ml-create]'); await p.waitForTimeout(600);
ok('si el código justo se repite, reintenta y lo crea', (await calls(p)).filter(x => x[0] === 'marketing_links' && x[1] === 'insert').length === 2 && (await p.textContent('#linksview')).includes('¡Listo!'));
await p.close();

// 5) Lista con medición, archivar, restaurar y eliminar
const rows = [
  { id: 'a1', name: 'Reel catálogo', kind: 'pagina', ref: 'catalogo', path: '/catalogo.html', channel: 'instagram', campaign: 'reel-catalogo-aa11', archived: false, created_at: new Date(Date.now() - 3 * 864e5).toISOString() },
  { id: 'a2', name: 'Cartel local', kind: 'pagina', ref: 'inicio', path: '/', channel: 'qr', campaign: 'cartel-local-bb22', archived: false, created_at: new Date(Date.now() - 9 * 864e5).toISOString() }];
({ p } = await open(baseCfg({ tables: { marketing_links: rows }, rpc: { links_stats: [{ campaign: 'reel-catalogo-aa11', visits: 12, acted: 3, last: new Date().toISOString() }] } })));
let t = await p.textContent('#linksview');
ok('muestra visitas y porcentaje que pidió o agregó (12 y 25%)', t.includes('12') && t.includes('25%') && t.includes('pidieron o agregaron'));
ok('un link sin visitas lo dice', t.includes('Cartel local') && t.includes('Todavía sin visitas'));
const kp = (await p.textContent('.ml-kpis')).replace(/\s+/g, ' ');
ok('la portada resume: links activos, visitas traídas y % que pidió o agregó', kp.includes('2links activos') && kp.includes('12visitas traídas') && kp.includes('25%pidieron o agregaron'), kp);
await p.waitForSelector('#ml-hero-qr canvas');
ok('la portada muestra un QR de ejemplo con el estilo de marca', (await p.$$('#ml-hero-qr canvas')).length === 1);
await p.locator('.ml-hero:visible').screenshot({ path: path.join(root, 'tests', 'links-portada.png') });
await p.click('[data-ml-arch=a2]'); await p.waitForTimeout(300);
ok('archivar lo oculta y guarda el cambio', !(await p.textContent('#linksview')).includes('Cartel local') && (await calls(p)).some(c => c[1] === 'update' && c[3] === '{"archived":true}'));
await p.click('[data-ml-showarch]'); ok('"Ver archivados" lo muestra', (await p.textContent('#linksview')).includes('Cartel local') && (await p.textContent('#linksview')).includes('archivado'));
await p.click('[data-ml-arch=a2]'); await p.waitForTimeout(300);
ok('restaurar lo devuelve a la lista', (await calls(p)).some(c => c[1] === 'update' && c[3] === '{"archived":false}'));
await p.click('[data-ml-del=a1]'); await p.waitForSelector('#confirm-dialog[open]'); await p.click('#cf-yes'); await p.waitForTimeout(400);
ok('eliminar pide confirmación y borra', (await calls(p)).some(c => c[1] === 'delete' && c[2].includes('a1')) && !(await p.textContent('#linksview')).includes('Reel catálogo'));
// 6) Ventana del QR de un link guardado
await p.click('[data-ml-qr=a2]'); await p.waitForSelector('#qr-dialog[open]');
ok('"Ver QR" abre la ventana con el QR y el link', (await p.$$('#qr-box canvas')).length === 1 && (await p.textContent('#qr-url')).includes('utm_campaign=cartel-local-bb22'));
const [dl3] = await Promise.all([p.waitForEvent('download'), p.click('#qr-png')]);
const read3 = await decode(p, fs.readFileSync(await dl3.path()));
if (jsqr) ok('el QR de la ventana también se lee bien', read3 === 'https://www.upsky.com.ar/?utm_source=qr&utm_campaign=cartel-local-bb22', String(read3));
await p.click('#qr-close'); await p.close();

// 6b) Diseños: por defecto sin diseño; cuatro formatos con el QR legible y el tamaño exacto
const SIZES = { wide: [1200, 630], square: [1080, 1080], story: [1080, 1920], a4: [2480, 3508] };
({ p } = await open(baseCfg()));
ok('por defecto el diseño es "Sin diseño"', (await p.getAttribute('[data-ml-design=none]', 'aria-pressed')) === 'true');
await p.click('[data-ml-create]'); await p.waitForTimeout(400);
ok('un link creado sin tocar el diseño se guarda como "none"', (await insertOf(p)).design === 'none' && (await insertOf(p)).title1 === null);
await p.click('[data-ml-design=wide]');
ok('textos por defecto de Inicio: "MÁS ENERGÍA" / "PARA TU DÍA"', (await p.inputValue('#ml-t1')) === 'MÁS ENERGÍA' && (await p.inputValue('#ml-t2')) === 'PARA TU DÍA');
ok('hay vista previa del banner', (await p.$$('#ml-prev canvas')).length === 1);
for (const [design, [w, h]] of Object.entries(SIZES)) {
  await p.click(`[data-ml-design=${design}]`); await p.click('[data-ml-create]'); await p.waitForTimeout(700);
  const ins = await insertOf(p), url = await p.inputValue('.ml-res input');
  ok(`${design}: se guarda con su diseño y textos`, ins.design === design && ins.title1 === 'MÁS ENERGÍA' && ins.title2 === 'PARA TU DÍA', JSON.stringify(ins));
  ok(`${design}: el resultado muestra el banner`, (await p.$$('#ml-resbn canvas')).length === 1);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-bn]')]);
  const buf = fs.readFileSync(await d.path());
  fs.writeFileSync(path.join(root, 'tests', `banner-${design}.png`), buf);
  ok(`${design}: PNG de ${w} × ${h}`, buf.readUInt32BE(16) === w && buf.readUInt32BE(20) === h && d.suggestedFilename().startsWith(`banner-${design}-`), `${buf.readUInt32BE(16)}×${buf.readUInt32BE(20)} ${d.suggestedFilename()}`);
  if (jsqr) ok(`${design}: el QR dentro del banner se escanea y da el link`, (await decode(p, buf)) === url);
}
const [dq] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-png]')]);
ok('"Solo el QR" baja el QR sin diseño', fs.readFileSync(await dq.path()).readUInt32BE(16) === fs.readFileSync(await dq.path()).readUInt32BE(20) && dq.suggestedFilename().startsWith('qr-'));
await p.close();

// 6c) Textos por defecto según lo que se comparte, y los que escribe la persona no se pisan
({ p } = await open(baseCfg()));
await p.click('[data-ml-design=square]'); await p.click('[data-ml-kind=producto]');
ok('producto: "ESCANEÁ" / "Y PEDÍ" y el nombre como texto chico', (await p.inputValue('#ml-t1')) === 'ESCANEÁ' && (await p.inputValue('#ml-t2')) === 'Y PEDÍ' && (await p.inputValue('#ml-sub')) === 'Pack Energía x6');
await p.click('[data-ml-kind=evento]');
ok('evento: "SUMATE AL" / "EVENTO" y el nombre con la fecha', (await p.inputValue('#ml-t1')) === 'SUMATE AL' && (await p.inputValue('#ml-sub')).startsWith('Noche UP SKY'));
await p.fill('#ml-t1', 'NOCHE DE'); await p.dispatchEvent('#ml-t1', 'input'); await p.click('[data-ml-kind=producto]');
ok('si la persona escribió su título, al cambiar de destino no se pisa', (await p.inputValue('#ml-t1')) === 'NOCHE DE');
// textos largos: no rompen el banner y el QR sigue leyéndose
await p.fill('#ml-t1', 'UN TITULAR MUY LARGO PARA PROBAR EL AJUSTE'); await p.dispatchEvent('#ml-t1', 'input');
await p.fill('#ml-sub', 'Un texto chico bastante largo '.repeat(3)); await p.dispatchEvent('#ml-sub', 'input');
await p.click('[data-ml-design=story]'); await p.click('[data-ml-create]'); await p.waitForTimeout(700);
const urlL = await p.inputValue('.ml-res input'); const [dlL] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-bn]')]);
const bufL = fs.readFileSync(await dlL.path()); fs.writeFileSync(path.join(root, 'tests', 'banner-largo.png'), bufL);
if (jsqr) ok('con textos largos el QR del banner se sigue leyendo', (await decode(p, bufL)) === urlL);
await p.close();

// 6d) Ver QR y diseño de un link guardado: cambiar el diseño, descargar y guardar
({ p } = await open(baseCfg({ tables: { marketing_links: [{ id: 'k1', name: 'Cartel local', kind: 'pagina', ref: 'catalogo', path: '/catalogo.html', channel: 'qr', campaign: 'cartel-local-cc33', archived: false, design: 'none', created_at: new Date().toISOString() }] } })));
await p.click('[data-ml-qr=k1]'); await p.waitForSelector('#qr-dialog[open]');
ok('el link guardado sin diseño muestra el QR plano y no ofrece guardar', (await p.$$('#qr-box canvas')).length === 1 && (await p.isHidden('#qr-save')) && (await p.isHidden('#qr-texts')));
await p.click('[data-qd-design=wide]'); await p.waitForTimeout(500);
ok('al elegir un diseño aparece el banner, los textos y "Guardar diseño"', (await p.$$('#qr-box canvas')).length === 1 && (await p.isVisible('#qr-texts')) && (await p.isVisible('#qr-save')) && (await p.inputValue('#qd-t1')) === 'ESCANEÁ');
await p.fill('#qd-t2', 'Y SUMATE'); await p.dispatchEvent('#qd-t2', 'input');
const [dd] = await Promise.all([p.waitForEvent('download'), p.click('#qr-png')]);
const bd = fs.readFileSync(await dd.path());
ok('descarga el banner con el diseño elegido aunque no se haya guardado', bd.readUInt32BE(16) === 1200 && bd.readUInt32BE(20) === 630);
if (jsqr) ok('y el QR de ese banner da el link del link guardado', (await decode(p, bd)) === 'https://www.upsky.com.ar/catalogo.html?utm_source=qr&utm_campaign=cartel-local-cc33');
await p.click('#qr-save'); await p.waitForTimeout(400);
const upd = (await calls(p)).filter(c => c[1] === 'update').pop();
ok('"Guardar diseño" guarda diseño y textos', upd && JSON.parse(upd[3]).design === 'wide' && JSON.parse(upd[3]).title2 === 'Y SUMATE' && JSON.parse(upd[3]).title1 === 'ESCANEÁ', upd && upd[3]);
ok('la lista muestra el diseño del link', (await p.textContent('#linksview')).includes('Banner horizontal'));
await p.click('[data-qd-design=none]'); await p.click('#qr-save'); await p.waitForTimeout(300);
ok('volver a "Sin diseño" se puede guardar (borra los textos)', JSON.parse((await calls(p)).filter(c => c[1] === 'update').pop()[3]).title1 === null);
await p.close();

// 6e) Estilo de marca: magenta + redondeado + rayo de UP SKY. Tiene que seguir leyéndose (PNG y SVG).
async function decodeSvg(p, svg) { // dibuja el SVG como imagen y lo escanea
  if (!jsqr) return null; await p.addScriptTag({ content: jsqr }).catch(() => {});
  return p.evaluate(async (s) => { const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 1000; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 1000); x.drawImage(img, 0, 0, 1000, 1000); const d = x.getImageData(0, 0, 1000, 1000); const r = jsQR(d.data, 1000, 1000); return r && r.data; }, svg);
}
({ p } = await open(baseCfg()));
ok('por defecto: negro, cuadrado, sin logo', (await p.getAttribute('[data-ml-color=black]', 'aria-pressed')) === 'true' && (await p.getAttribute('[data-ml-shape=square]', 'aria-pressed')) === 'true' && (await p.getAttribute('[data-ml-logo=false]', 'aria-pressed')) === 'true');
await p.click('[data-ml-color=magenta]'); await p.click('[data-ml-shape=round]'); await p.click('[data-ml-logo=true]');
await p.click('[data-ml-create]'); await p.waitForTimeout(600);
const sIns = await insertOf(p), sUrl = await p.inputValue('.ml-res input');
ok('guarda color, forma y logo', sIns.qr_color === 'magenta' && sIns.qr_shape === 'round' && sIns.qr_logo === true && sIns.design === 'none', JSON.stringify(sIns));
let [dStyle] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-png]')]);
const bStyle = fs.readFileSync(await dStyle.path()); fs.writeFileSync(path.join(root, 'tests', 'qr-marca.png'), bStyle);
ok('PNG de marca de buen tamaño para imprimir (≥ 1200 px)', bStyle.readUInt32BE(16) >= 1200, `${bStyle.readUInt32BE(16)} px`);
if (jsqr) ok('el QR magenta, redondeado y con rayo se escanea y da el link', (await decode(p, bStyle)) === sUrl);
const [dSvg] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-svg]')]);
const svgTxt = fs.readFileSync(await dSvg.path(), 'utf8');
ok('el SVG es vectorial: color de marca, rayo y módulos redondeados', svgTxt.includes('#d11266') && svgTxt.includes('<polygon') && svgTxt.includes(' a0.34,0.34') === false && svgTxt.includes('a0.34,0.34'), svgTxt.slice(0, 120));
if (jsqr) ok('el SVG de imprenta también se escanea y da el link', (await decodeSvg(p, svgTxt)) === sUrl);
ok('el link guardado queda marcado como "QR de marca"', (await p.textContent('#linksview')).includes('QR de marca'));
await p.close();

// 6f) Los cuatro marcos para imprimir (al doble de tamaño), con el estilo de marca y legibles
const FR = { label: [2000, 2560], scan: [2000, 2360], phone: [1800, 3120], bubble: [3400, 1280] };
({ p } = await open(baseCfg()));
await p.click('[data-ml-color=magenta]'); await p.click('[data-ml-shape=round]'); await p.click('[data-ml-logo=true]');
for (const [fr, [w, h]] of Object.entries(FR)) {
  await p.click(`[data-ml-design=${fr}]`);
  if (fr === 'label') ok('en los marcos el texto por defecto es "ESCANEÁ ME" y hay un solo campo de texto', (await p.inputValue('#ml-t1')) === 'ESCANEÁ ME' && (await p.$$('#ml-t2')).length === 0 && (await p.$$('#ml-sub')).length === 0);
  await p.click('[data-ml-create]'); await p.waitForTimeout(700);
  const ins = await insertOf(p), url = await p.inputValue('.ml-res input');
  ok(`${fr}: se guarda con su marco, texto y estilo`, ins.design === fr && ins.title1 === 'ESCANEÁ ME' && ins.title2 === null && ins.qr_logo === true, JSON.stringify(ins));
  const [dd] = await Promise.all([p.waitForEvent('download'), p.click('[data-ml-bn]')]);
  const bb = fs.readFileSync(await dd.path()); fs.writeFileSync(path.join(root, 'tests', `frame-${fr}.png`), bb);
  ok(`${fr}: PNG de ${w} × ${h}`, bb.readUInt32BE(16) === w && bb.readUInt32BE(20) === h && dd.suggestedFilename().startsWith(`marco-${fr}-`), `${bb.readUInt32BE(16)}×${bb.readUInt32BE(20)} ${dd.suggestedFilename()}`);
  if (jsqr) ok(`${fr}: el QR dentro del marco se escanea y da el link`, (await decode(p, bb)) === url);
}
await p.close();

// 6g) Estilo y marco desde "Ver QR y diseño" de un link ya guardado
({ p } = await open(baseCfg({ tables: { marketing_links: [{ id: 'k2', name: 'Mesa 4', kind: 'pagina', ref: 'catalogo', path: '/catalogo.html', channel: 'qr', campaign: 'mesa-4-dd44', archived: false, design: 'none', qr_color: 'black', qr_shape: 'square', qr_logo: false, created_at: new Date().toISOString() }] } })));
await p.click('[data-ml-qr=k2]'); await p.waitForSelector('#qr-dialog[open]');
await p.click('[data-qd-color=magenta]'); await p.click('[data-qd-logo=true]'); await p.click('[data-qd-design=label]'); await p.waitForTimeout(500);
ok('en la ventana: estilo y marco con "Guardar diseño" y un solo texto', (await p.isVisible('#qr-save')) && (await p.isHidden('#qd-t2-l')) && (await p.inputValue('#qd-t1')) === 'ESCANEÁ');
await p.fill('#qd-t1', 'ESCANEÁ ME'); await p.dispatchEvent('#qd-t1', 'input');
await p.click('#qr-save'); await p.waitForTimeout(400);
const u6 = JSON.parse((await calls(p)).filter(c => c[1] === 'update').pop()[3]);
ok('se guardan estilo, marco y texto', u6.design === 'label' && u6.qr_color === 'magenta' && u6.qr_logo === true && u6.qr_shape === 'square' && u6.title1 === 'ESCANEÁ ME' && u6.title2 === null, JSON.stringify(u6));
const [d7] = await Promise.all([p.waitForEvent('download'), p.click('#qr-png')]);
const b7 = fs.readFileSync(await d7.path());
ok('descarga el marco ya guardado', b7.readUInt32BE(16) === 2000 && b7.readUInt32BE(20) === 2560);
if (jsqr) ok('y se escanea con el link del link guardado', (await decode(p, b7)) === 'https://www.upsky.com.ar/catalogo.html?utm_source=qr&utm_campaign=mesa-4-dd44');
await p.close();

// 7) Sin productos ni eventos, y celular
({ p } = await open(baseCfg({ tables: { items: [] } })));
await p.click('[data-ml-kind=producto]');
ok('sin productos visibles lo explica y no deja crear', (await p.textContent('#linksview')).includes('No hay productos visibles') && (await p.$eval('[data-ml-create]', b => b.disabled)));
await p.close();
({ p } = await open(baseCfg({ tables: { marketing_links: rows } }), { width: 390, height: 844 }));
ok('celular: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await p.screenshot({ path: path.join(root, 'tests', 'links-celular.png'), fullPage: true });
await browser.close();
