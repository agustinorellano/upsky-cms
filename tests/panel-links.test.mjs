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
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  await p.route('**/vendor/supabase-js-2.58.0.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE(cfg) }));
  await p.route('https://api.open-meteo.com/**', r => r.abort()); await p.route('https://fonts.*/**', r => r.abort());
  await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(500);
  await p.click('#nav [data-view=links]'); await p.waitForTimeout(500);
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
ok('el link tiene base, etiquetas y destino', url1 === `https://upsky-energydrink.vercel.app/p/pack-energia-x6-${PID}?utm_source=instagram&utm_campaign=${i1.campaign}`, url1);
ok('se ve el QR', (await p.$$('.ml-res .ml-qr svg path')).length === 1);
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
ok('evento: las etiquetas van antes del #', u2 === `https://upsky-energydrink.vercel.app/evento.html?utm_source=newsletter&utm_campaign=${i2.campaign}#${EID}`, u2);
await p.click('[data-ml-kind=pagina]'); await p.selectOption('#ml-ref', 'comunidad'); await p.click('[data-ml-ch=qr]'); await p.click('[data-ml-create]'); await p.waitForTimeout(400);
const u3 = await p.inputValue('.ml-res input');
ok('sección con ancla (Comunidad) y canal QR impreso', u3.startsWith('https://upsky-energydrink.vercel.app/?utm_source=qr&utm_campaign=') && u3.endsWith('#lifestyle'), u3);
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
await p.click('[data-ml-arch=a2]'); await p.waitForTimeout(300);
ok('archivar lo oculta y guarda el cambio', !(await p.textContent('#linksview')).includes('Cartel local') && (await calls(p)).some(c => c[1] === 'update' && c[3] === '{"archived":true}'));
await p.click('[data-ml-showarch]'); ok('"Ver archivados" lo muestra', (await p.textContent('#linksview')).includes('Cartel local') && (await p.textContent('#linksview')).includes('archivado'));
await p.click('[data-ml-arch=a2]'); await p.waitForTimeout(300);
ok('restaurar lo devuelve a la lista', (await calls(p)).some(c => c[1] === 'update' && c[3] === '{"archived":false}'));
await p.click('[data-ml-del=a1]'); await p.waitForSelector('#confirm-dialog[open]'); await p.click('#cf-yes'); await p.waitForTimeout(400);
ok('eliminar pide confirmación y borra', (await calls(p)).some(c => c[1] === 'delete' && c[2].includes('a1')) && !(await p.textContent('#linksview')).includes('Reel catálogo'));
// 6) Ventana del QR de un link guardado
await p.click('[data-ml-qr=a2]'); await p.waitForSelector('#qr-dialog[open]');
ok('"Ver QR" abre la ventana con el QR y el link', (await p.$$('#qr-box svg path')).length === 1 && (await p.textContent('#qr-url')).includes('utm_campaign=cartel-local-bb22'));
const [dl3] = await Promise.all([p.waitForEvent('download'), p.click('#qr-png')]);
const read3 = await decode(p, fs.readFileSync(await dl3.path()));
if (jsqr) ok('el QR de la ventana también se lee bien', read3 === 'https://upsky-energydrink.vercel.app/?utm_source=qr&utm_campaign=cartel-local-bb22', String(read3));
await p.click('#qr-close'); await p.close();

// 7) Sin productos ni eventos, y celular
({ p } = await open(baseCfg({ tables: { items: [] } })));
await p.click('[data-ml-kind=producto]');
ok('sin productos visibles lo explica y no deja crear', (await p.textContent('#linksview')).includes('No hay productos visibles') && (await p.$eval('[data-ml-create]', b => b.disabled)));
await p.close();
({ p } = await open(baseCfg({ tables: { marketing_links: rows } }), { width: 390, height: 844 }));
ok('celular: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
await p.screenshot({ path: path.join(root, 'tests', 'links-celular.png'), fullPage: true });
await browser.close();
