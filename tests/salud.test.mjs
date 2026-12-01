// Prueba de la función "salud" con una base y una red simuladas. Ejecutar: node tests/salud.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import assert from 'node:assert/strict'; import os from 'node:os';
const dir = path.dirname(fileURLToPath(import.meta.url));
let src = fs.readFileSync(path.join(dir, '../supabase/functions/salud/index.ts'), 'utf8');
src = src.replace("import { createClient } from 'npm:@supabase/supabase-js@2';", 'const createClient = globalThis.__createClient;');
const tmp = path.join(os.tmpdir(), 'salud-under-test.ts'); fs.writeFileSync(tmp, src);

function setup({ siteOk = true, prevOk = null, baseErr = null, logTaken = new Set() }) {
  const inserted = [], pushes = [];
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc' })[k] } };
  globalThis.__createClient = () => ({
    from: (t) => ({
      select: () => ({ eq: (c, v) => ({ maybeSingle: async () => ({ data: t === 'push_config' ? { secret: 'abc' } : null }), order: () => ({ limit: async () => ({ data: prevOk === null ? [] : [{ ok: prevOk }] }) }) }), limit: async () => ({ error: baseErr }) }),
      insert: (rows) => { if (t === 'push_log') { const k = rows.key; if (logTaken.has(k)) return { select: async () => ({ data: [] }) }; logTaken.add(k); inserted.push([t, k]); return { select: async () => ({ data: [{ key: k }] }) }; } inserted.push([t, rows]); return Promise.resolve({}); },
    }),
    storage: { listBuckets: async () => ({ data: [{}], error: null }) },
  });
  globalThis.fetch = async (u, o) => {
    u = String(u);
    if (u.includes('/functions/v1/push')) { pushes.push(JSON.parse(o.body)); return new Response('{}'); }
    if (u.includes('/rest/v1/items')) return new Response('[]', { status: 200 });
    if (u.startsWith('https://upsky-energydrink')) return siteOk ? new Response('<html>ok</html>') : new Response('boom', { status: 503 });
    return new Response('<html>panel</html>');
  };
  return { inserted, pushes };
}
let n = 0;
async function run(opts) {
  const env = setup(opts); let handler;
  // cada corrida usa una copia distinta del archivo, para que Node la evalúe de nuevo
  const copy = path.join(os.tmpdir(), `salud-under-test-${process.pid}-${++n}.ts`); fs.writeFileSync(copy, src);
  globalThis.Deno.serve = (h) => { handler = h; };
  await import(pathToFileURL(copy).href); 
  const call = (secret) => handler(new Request('https://f', { method: 'POST', headers: secret ? { 'x-push-secret': secret } : {} }));
  return { ...env, call };
}

// 1) sin secreto: rechazado
let t = await run({}); assert.equal((await t.call()).status, 401); assert.equal((await t.call('mal')).status, 401);
// 2) todo bien: guarda 5 chequeos y no avisa
t = await run({ prevOk: true }); let r = await (await t.call('abc')).json();
assert.deepEqual(r.failing, []); assert.equal(t.inserted.find(x => x[0] === 'health_checks')[1].length, 5); assert.equal(t.pushes.length, 0);
// 3) primera falla: se anota pero todavía no avisa (hace falta que falle dos veces)
t = await run({ siteOk: false, prevOk: true }); r = await (await t.call('abc')).json();
assert.deepEqual(r.failing, ['sitio']); assert.equal(t.pushes.length, 0);
// 4) falla otra vez seguida: avisa una sola vez
const taken = new Set(); t = await run({ siteOk: false, prevOk: false, logTaken: taken }); r = await (await t.call('abc')).json();
// con prevOk=false TODOS los chequeos anteriores figuran caídos: los que ahora andan "se recuperaron"
assert.ok(t.pushes.some(p => /sitio web no responde/.test(p.title))); assert.ok(t.pushes.filter(p => /no responde/.test(p.title)).length === 1);
// 5) misma hora: no repite el aviso de caída
t = await run({ siteOk: false, prevOk: false, logTaken: taken }); await t.call('abc'); assert.equal(t.pushes.filter(p => /no responde/.test(p.title)).length, 0);
// 6) se recupera: avisa que volvió
t = await run({ siteOk: true, prevOk: false }); await t.call('abc'); assert.ok(t.pushes.some(p => /volvió a funcionar/.test(p.title)));
// 7) base caída
t = await run({ baseErr: { message: 'timeout' }, prevOk: true }); r = await (await t.call('abc')).json(); assert.deepEqual(r.failing, ['base']);
console.log('salud: 7 pruebas OK');
