// Prueba de la función "pagos" (cobro con Mercado Pago) con una base y una red simuladas. Ejecutar: node tests/pagos.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import assert from 'node:assert/strict'; import os from 'node:os'; import crypto from 'node:crypto';
const dir = path.dirname(fileURLToPath(import.meta.url));
let src = fs.readFileSync(path.join(dir, '../supabase/functions/pagos/index.ts'), 'utf8');
src = src.replace("import { createClient } from 'npm:@supabase/supabase-js@2';", 'const createClient = globalThis.__createClient;');
const tmp = path.join(os.tmpdir(), 'pagos-under-test.ts'); fs.writeFileSync(tmp, src);

const PLAN = { id: 'plan1', reason: 'Primeros pasos | CMS', auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: 150000, currency_id: 'ARS' } };
let n = 0; const ok = (m) => console.log('OK    ' + m); const T = async (m, f) => { try { await f(); ok(m); } catch (e) { console.log('FALLA ' + m + '\n      ' + e.message); process.exitCode = 1; } };

// Base en memoria con lo mínimo que usa la función
function makeDb(tables) {
  const mk = (name) => { const st = { name, f: [], ins: [], ord: null, lim: null };
    const b = new Proxy(function () {}, { get(_, k) {
      if (k === 'then') return (res, rej) => Promise.resolve(run(st)).then(res, rej);
      if (k === 'maybeSingle') return () => Promise.resolve(run(st, true));
      if (k === 'eq') return (c, v) => { st.f.push([c, v]); return b; };
      if (k === 'in') return (c, v) => { st.ins.push([c, v]); return b; };
      if (k === 'order') return (c) => { st.ord = c; return b; };
      if (k === 'limit') return (x) => { st.lim = x; return b; };
      if (k === 'select') return () => b;
      if (k === 'upsert') return (row) => { st.op = 'upsert'; st.row = row; return b; };
      return () => b; } }); return b; };
  function run(st, one) {
    const rows = tables[st.name] || (tables[st.name] = []);
    if (st.op === 'upsert') { if (st.name === 'billing_payments' && !(tables.billing_subscriptions || []).some(s => s.id === st.row.preapproval_id)) return { error: { message: 'fk' } };
      const i = rows.findIndex(r => r.id === st.row.id); if (i >= 0) rows[i] = { ...rows[i], ...st.row }; else rows.push({ created_at: new Date(++n * 1000).toISOString(), ...st.row }); return { error: null }; }
    let hit = rows.filter(r => st.f.every(([c, v]) => r[c] === v) && st.ins.every(([c, v]) => v.includes(r[c])));
    if (st.ord) hit = hit.slice().sort((a, b) => String(b[st.ord]).localeCompare(String(a[st.ord])));
    if (st.lim) hit = hit.slice(0, st.lim);
    return one ? { data: hit[0] || null, error: null } : { data: hit, error: null }; }
  return { from: mk };
}

async function setup({ env = {}, admin = true, caller = 'cliente@up.com', mpRoutes = {} } = {}) {
  const tables = { team_members: [{ email: 'cliente@up.com', role: admin ? 'admin' : 'editor' }], push_config: [{ id: 1, secret: 'pushsecret' }], billing_subscriptions: [], billing_payments: [] };
  const E = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc', MP_ACCESS_TOKEN: 'APP_USR-secret', MP_PUBLIC_KEY: 'APP_USR-public', MP_PLAN_ID: 'plan1', ...env };
  let handler; const calls = [], pushes = [];
  globalThis.Deno = { env: { get: (k) => E[k] }, serve: (h) => { handler = h; } };
  globalThis.__createClient = (url, key, opts) => {
    const db = makeDb(tables);
    if (key === 'anon') return { auth: { getUser: async () => (opts?.global?.headers?.Authorization === 'Bearer good' ? { data: { user: { email: caller } }, error: null } : { data: null, error: { message: 'x' } }) } };
    return db;
  };
  globalThis.fetch = async (u, o = {}) => {
    u = String(u);
    if (u.includes('/functions/v1/push')) { pushes.push(JSON.parse(o.body)); return new Response('{}'); }
    const m = u.replace('https://api.mercadopago.com', ''); calls.push({ m, method: o.method || 'GET', body: o.body ? JSON.parse(o.body) : null, auth: o.headers?.Authorization });
    for (const [pat, fn] of Object.entries(mpRoutes)) if (m.startsWith(pat.split(' ')[1]) && (o.method || 'GET') === pat.split(' ')[0]) { const r = fn(o.body ? JSON.parse(o.body) : null, m); return new Response(JSON.stringify(r.body), { status: r.status || 200 }); }
    if (m.startsWith('/preapproval_plan/plan1')) return new Response(JSON.stringify(PLAN));
    if (m.startsWith('/preapproval_plan/search')) return new Response(JSON.stringify({ results: [{ id: 'plan1', reason: 'primeros pasos | cms', auto_recurring: PLAN.auto_recurring }, { id: 'otro', reason: 'Otra marca' }] }));
    return new Response('{}', { status: 404 });
  };
  await import(pathToFileURL(tmp).href + '?v=' + Math.random());
  const call = (body, { auth = 'Bearer good', query = '', headers = {} } = {}) => handler(new Request('https://x.supabase.co/functions/v1/pagos' + query, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}), ...headers }, body: JSON.stringify(body) }));
  return { call, tables, calls, pushes };
}
const mod = async () => { await setup(); return import(pathToFileURL(tmp).href + '?pure=' + Math.random()); };

// ── Funciones puras ──
await T('mapSub: arma la fila de la suscripción', async () => { const { mapSub } = await mod(); const r = mapSub({ id: 123, preapproval_plan_id: 'plan1', status: 'authorized', payer_email: 'a@b.com', reason: 'R', next_payment_date: '2026-12-01', auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: 150000, currency_id: 'ARS' }, summarized: { last_charged_date: '2026-11-01', last_charged_amount: 150000 } }); assert.deepEqual([r.id, r.status, r.amount, r.currency, r.last_charged_amount], ['123', 'authorized', 150000, 'ARS', 150000]); });
await T('payStatus: pagado, rechazado, pendiente y cancelado', async () => { const { payStatus } = await mod(); assert.equal(payStatus({ status: 'processed', payment: { status: 'approved' } }), 'paid'); assert.equal(payStatus({ status: 'recycling' }), 'rejected'); assert.equal(payStatus({ status: 'processed', payment: { status: 'rejected' } }), 'rejected'); assert.equal(payStatus({ status: 'scheduled' }), 'pending'); assert.equal(payStatus({ status: 'cancelled' }), 'cancelled'); });
await T('firma: válida con la clave correcta, inválida con otra o alterada', async () => { const { signatureOk } = await mod(); const ts = '1704908010', id = 'ABC123', rid = 'req-1', secret = 'clave'; const v1 = crypto.createHmac('sha256', secret).update(`id:abc123;request-id:${rid};ts:${ts};`).digest('hex'); assert.equal(await signatureOk(secret, `ts=${ts},v1=${v1}`, rid, id), true); assert.equal(await signatureOk('otra', `ts=${ts},v1=${v1}`, rid, id), false); assert.equal(await signatureOk(secret, `ts=${ts},v1=${v1}`, 'req-2', id), false); assert.equal(await signatureOk(secret, 'basura', rid, id), false); });

// ── Acciones del panel ──
await T('sin sesión: 401; editor: 403', async () => { let s = await setup(); assert.equal((await s.call({ action: 'config' }, { auth: null })).status, 401); s = await setup({ admin: false }); assert.equal((await s.call({ action: 'config' })).status, 403); });
await T('sin clave de Mercado Pago: 503 con mensaje claro', async () => { const s = await setup({ env: { MP_ACCESS_TOKEN: undefined } }); const r = await s.call({ action: 'config' }); assert.equal(r.status, 503); assert.match((await r.json()).error, /todavía no está conectado/); });
await T('config: devuelve clave pública y el plan ($150.000 ARS por mes) sin exponer el token', async () => { const s = await setup(); const r = await s.call({ action: 'config' }), j = await r.json(); assert.deepEqual([j.ok, j.publicKey, j.plan.amount, j.plan.currency, j.plan.frequency_type], [true, 'APP_USR-public', 150000, 'ARS', 'months']); assert.ok(!JSON.stringify(j).includes('secret')); });
await T('config: sin MP_PLAN_ID busca el plan activo por nombre', async () => { const s = await setup({ env: { MP_PLAN_ID: undefined } }); const j = await (await s.call({ action: 'config' })).json(); assert.equal(j.plan.id, 'plan1'); assert.ok(s.calls.some(c => c.m.startsWith('/preapproval_plan/search'))); });
await T('subscribe: valida tarjeta y mail', async () => { const s = await setup(); assert.equal((await s.call({ action: 'subscribe', payer_email: 'a@b.com' })).status, 400); const r = await s.call({ action: 'subscribe', card_token_id: 'tok', payer_email: 'mal' }); assert.equal(r.status, 400); assert.match((await r.json()).error, /mail/); });
const MP_OK = { 'POST /preapproval': (b) => ({ body: { id: 'sub1', preapproval_plan_id: b.preapproval_plan_id, status: 'authorized', payer_email: b.payer_email, reason: b.reason, next_payment_date: '2027-01-01T00:00:00Z', auto_recurring: b.auto_recurring } }) };
await T('subscribe: crea la suscripción con el plan, el token de tarjeta y estado authorized, y la guarda', async () => {
  const s = await setup({ mpRoutes: MP_OK }); const r = await s.call({ action: 'subscribe', card_token_id: 'tok123', payer_email: 'Cliente@Up.com' }), j = await r.json();
  assert.equal(j.ok, true); const c = s.calls.find(x => x.method === 'POST' && x.m === '/preapproval');
  assert.deepEqual([c.body.preapproval_plan_id, c.body.card_token_id, c.body.status, c.body.payer_email, c.body.auto_recurring.transaction_amount, c.body.auto_recurring.currency_id], ['plan1', 'tok123', 'authorized', 'cliente@up.com', 150000, 'ARS']);
  assert.equal(c.auth, 'Bearer APP_USR-secret'); assert.equal(s.tables.billing_subscriptions[0].id, 'sub1'); assert.equal(s.tables.billing_subscriptions[0].amount, 150000); });
await T('subscribe: con una suscripción activa no cobra otra vez (409)', async () => { const s = await setup({ mpRoutes: MP_OK }); s.tables.billing_subscriptions.push({ id: 'sub0', status: 'authorized' }); const r = await s.call({ action: 'subscribe', card_token_id: 'tok', payer_email: 'a@b.com' }); assert.equal(r.status, 409); assert.ok(!s.calls.some(c => c.method === 'POST')); });
await T('subscribe: si Mercado Pago rechaza, devuelve su mensaje y no guarda nada', async () => { const s = await setup({ mpRoutes: { 'POST /preapproval': () => ({ status: 400, body: { message: 'Card token service not found' } }) } }); const r = await s.call({ action: 'subscribe', card_token_id: 'tok', payer_email: 'a@b.com' }); assert.equal(r.status, 400); assert.match((await r.json()).error, /Card token service not found/); assert.equal(s.tables.billing_subscriptions.length, 0); });
await T('cancel: pide a Mercado Pago status cancelled y lo refleja', async () => { const s = await setup({ mpRoutes: { 'PUT /preapproval/sub1': (b) => ({ body: { id: 'sub1', status: b.status, preapproval_plan_id: 'plan1', auto_recurring: PLAN.auto_recurring } }) } }); s.tables.billing_subscriptions.push({ id: 'sub1', status: 'authorized', created_at: '2026-12-01' }); const j = await (await s.call({ action: 'cancel' })).json(); assert.equal(j.ok, true); assert.equal(s.calls.find(c => c.method === 'PUT').body.status, 'cancelled'); assert.equal(s.tables.billing_subscriptions[0].status, 'cancelled'); assert.ok(s.pushes.some(p => /cancelada/i.test(p.title))); });
await T('cancel: sin suscripción devuelve 404', async () => { const s = await setup(); assert.equal((await s.call({ action: 'cancel' })).status, 404); });

// ── Avisos de Mercado Pago ──
const SUB = (status) => ({ id: 'sub1', preapproval_plan_id: 'plan1', status, payer_email: 'a@b.com', reason: 'R', auto_recurring: PLAN.auto_recurring, next_payment_date: '2027-01-01T00:00:00Z' });
await T('aviso de suscripción: vuelve a consultar a Mercado Pago y guarda el estado real (no confía en el aviso)', async () => {
  const s = await setup({ mpRoutes: { 'GET /preapproval/sub1': () => ({ body: SUB('authorized') }), 'GET /authorized_payments/search': () => ({ body: { results: [] } }) } });
  const r = await s.call({ type: 'subscription_preapproval', data: { id: 'sub1' }, FAKE_STATUS: 'cancelled' }, { auth: null }); assert.equal(r.status, 200); assert.equal(s.tables.billing_subscriptions[0].status, 'authorized'); assert.equal(s.calls[0].auth, 'Bearer APP_USR-secret'); });
await T('aviso de una suscripción de otro plan (otra marca): se ignora', async () => { const s = await setup({ mpRoutes: { 'GET /preapproval/zzz': () => ({ body: { ...SUB('authorized'), id: 'zzz', preapproval_plan_id: 'otro' } }) } }); await s.call({ type: 'subscription_preapproval', data: { id: 'zzz' } }, { auth: null }); assert.equal(s.tables.billing_subscriptions.length, 0); });
await T('aviso con id por la URL (?type=…&data.id=…) también funciona', async () => { const s = await setup({ mpRoutes: { 'GET /preapproval/sub1': () => ({ body: SUB('authorized') }), 'GET /authorized_payments/search': () => ({ body: { results: [] } }) } }); const r = await s.call({}, { auth: null, query: '?type=subscription_preapproval&data.id=sub1' }); assert.equal(r.status, 200); assert.equal(s.tables.billing_subscriptions.length, 1); });
await T('cobro aprobado: queda "paid" con monto y fecha, sin aviso al soporte', async () => {
  const s = await setup({ mpRoutes: { 'GET /authorized_payments/ap1': () => ({ body: { id: 'ap1', preapproval_id: 'sub1', status: 'processed', transaction_amount: 150000, currency_id: 'ARS', payment: { status: 'approved' }, last_modified: '2027-01-01T10:00:00Z' } }), 'GET /preapproval/sub1': () => ({ body: SUB('authorized') }), 'GET /authorized_payments/search': () => ({ body: { results: [] } }) } });
  await s.call({ type: 'subscription_authorized_payment', data: { id: 'ap1' } }, { auth: null }); const p = s.tables.billing_payments[0]; assert.deepEqual([p.status, p.amount, p.paid_at], ['paid', 150000, '2027-01-01T10:00:00Z']); assert.equal(s.pushes.length, 0); });
await T('cobro rechazado: avisa al soporte una sola vez aunque el aviso llegue repetido', async () => {
  const s = await setup({ mpRoutes: { 'GET /authorized_payments/ap2': () => ({ body: { id: 'ap2', preapproval_id: 'sub1', status: 'recycling', transaction_amount: 150000, currency_id: 'ARS', retry_attempt: 1, payment: { status: 'rejected', status_detail: 'cc_rejected_insufficient_amount' } } }), 'GET /preapproval/sub1': () => ({ body: SUB('authorized') }), 'GET /authorized_payments/search': () => ({ body: { results: [] } }) } });
  await s.call({ type: 'subscription_authorized_payment', data: { id: 'ap2' } }, { auth: null }); await s.call({ type: 'subscription_authorized_payment', data: { id: 'ap2' } }, { auth: null });
  assert.equal(s.tables.billing_payments[0].status, 'rejected'); assert.equal(s.pushes.length, 1); assert.match(s.pushes[0].title, /rechazado/i); assert.match(s.tables.billing_payments[0].detail, /insufficient/); });
await T('suscripción que pasa a pausada: avisa al soporte; si no cambia, no repite', async () => {
  let st = 'authorized'; const s = await setup({ mpRoutes: { 'GET /preapproval/sub1': () => ({ body: SUB(st) }), 'GET /authorized_payments/search': () => ({ body: { results: [] } }) } });
  await s.call({ type: 'subscription_preapproval', data: { id: 'sub1' } }, { auth: null }); st = 'paused'; await s.call({ type: 'subscription_preapproval', data: { id: 'sub1' } }, { auth: null }); await s.call({ type: 'subscription_preapproval', data: { id: 'sub1' } }, { auth: null });
  assert.equal(s.tables.billing_subscriptions[0].status, 'paused'); assert.equal(s.pushes.length, 1); assert.match(s.pushes[0].title, /pausada/i); });
await T('firma del aviso: se informa si es válida o no, y se procesa igual (la verdad sale de la consulta a Mercado Pago)', async () => {
  const s = await setup({ env: { MP_WEBHOOK_SECRET: 'clave' }, mpRoutes: { 'GET /preapproval/sub1': () => ({ body: SUB('authorized') }), 'GET /authorized_payments/search': () => ({ body: { results: [] } }) } });
  const ts = '170', v1 = crypto.createHmac('sha256', 'clave').update(`id:sub1;request-id:r1;ts:${ts};`).digest('hex');
  const good = await (await s.call({ type: 'subscription_preapproval', data: { id: 'sub1' } }, { auth: null, headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'r1' } })).json();
  const bad = await (await s.call({ type: 'subscription_preapproval', data: { id: 'sub1' } }, { auth: null, headers: { 'x-signature': `ts=${ts},v1=00`, 'x-request-id': 'r1' } })).json();
  assert.deepEqual([good.signature, bad.signature], [true, false]); });
await T('un error de Mercado Pago al procesar un aviso igual responde 200 (para que no reintente sin parar)', async () => { const s = await setup({ mpRoutes: { 'GET /preapproval/sub1': () => { throw new Error('boom'); } } }); const r = await s.call({ type: 'subscription_preapproval', data: { id: 'sub1' } }, { auth: null }); assert.equal(r.status, 200); });
