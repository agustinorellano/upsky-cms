// UP SKY CMS · cobro de la suscripción con Mercado Pago (suscripción con plan asociado).
//
// El pago se hace adentro del panel: el formulario de tarjeta de Mercado Pago entrega un "token" de la tarjeta
// (los datos de la tarjeta nunca pasan por acá) y esta función crea la suscripción asociada al plan.
//
// Acciones del panel (POST, JSON, requieren sesión de administrador):
//   config     datos para mostrar el pago: clave pública, nombre y monto del plan
//   subscribe  { card_token_id, payer_email } crea la suscripción
//   cancel     cancela la suscripción
//   sync       vuelve a leer de Mercado Pago el estado de la suscripción y de sus cobros
// Notificaciones de Mercado Pago (POST sin sesión, ?type=… &data.id=…): la función NO confía en lo que dice el aviso:
//   solo toma el id y vuelve a consultar a Mercado Pago con el token de acceso. Un aviso falso solo provoca una consulta.
//
// Secretos (Supabase → Edge Functions → Secrets): MP_ACCESS_TOKEN, MP_PUBLIC_KEY,
//   MP_PLAN_ID (opcional: si no está, se busca el plan activo cuyo nombre sea MP_PLAN_REASON, "Primeros pasos | CMS" por defecto),
//   MP_WEBHOOK_SECRET (opcional: clave de "Webhooks" de Mercado Pago, para registrar si la firma es válida).
// Despliegue: supabase functions deploy pagos --no-verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2';

const MP = 'https://api.mercadopago.com';
const PANEL = 'https://upsky-cms.vercel.app/';
const ORIGINS = ['https://upsky-cms.vercel.app', 'http://localhost:5173', 'http://localhost:3000', 'http://localhost:8080'];
const TIMEOUT_MS = 15000;

function corsHeaders(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } });
const fail = (req: Request, error: string, status = 400) => json(req, { ok: false, error }, status);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// ── Funciones puras (se prueban aparte) ──────────────────────────────────────
export const mapSub = (p: any) => ({
  id: String(p.id), plan_id: p.preapproval_plan_id ?? null, reason: p.reason ?? null, status: String(p.status ?? 'pending'),
  payer_email: p.payer_email ?? null, amount: p.auto_recurring?.transaction_amount ?? null, currency: p.auto_recurring?.currency_id ?? 'ARS',
  frequency: p.auto_recurring?.frequency ?? null, frequency_type: p.auto_recurring?.frequency_type ?? null,
  next_payment_date: p.next_payment_date ?? null, last_charged_date: p.summarized?.last_charged_date ?? null,
  last_charged_amount: p.summarized?.last_charged_amount ?? null, updated_at: new Date().toISOString(),
});

// Estado de un cobro: pagado si está procesado y el pago fue aprobado; rechazado si Mercado Pago lo reintenta o lo rechazó.
export const payStatus = (p: any): 'paid' | 'pending' | 'rejected' | 'cancelled' => {
  const pay = p.payment?.status, st = p.status;
  if (st === 'cancelled') return 'cancelled';
  if (st === 'processed' && (pay === 'approved' || pay === undefined)) return 'paid';
  if (pay === 'rejected' || st === 'recycling' || (st === 'processed' && pay && pay !== 'approved')) return 'rejected';
  return 'pending';
};
export const mapPay = (p: any) => {
  const status = payStatus(p);
  return {
    id: String(p.id), preapproval_id: String(p.preapproval_id), status, amount: p.transaction_amount ?? null, currency: p.currency_id ?? 'ARS',
    paid_at: status === 'paid' ? (p.last_modified ?? p.debit_date ?? p.date_created ?? null) : null, retry_attempt: p.retry_attempt ?? null,
    detail: String(p.payment?.status_detail ?? p.rejection_code ?? '').slice(0, 200) || null,
  };
};

// Firma del aviso: HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" con la clave de Webhooks.
export async function signatureOk(secret: string, xSignature: string, requestId: string, dataId: string): Promise<boolean> {
  const parts = Object.fromEntries(xSignature.split(',').map((s) => s.trim().split('=').map((x) => x.trim()) as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
  const manifest = `id:${id};request-id:${requestId};ts:${parts.ts};`;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest)));
  const hex = Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
  return hex === parts.v1;
}

// ── Mercado Pago ─────────────────────────────────────────────────────────────
async function mp(path: string, init: RequestInit = {}) {
  const r = await fetch(`${MP}${path}`, {
    ...init, signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'Authorization': `Bearer ${Deno.env.get('MP_ACCESS_TOKEN') ?? ''}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await r.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { /* no es JSON */ }
  return { ok: r.ok, status: r.status, body };
}

async function resolvePlan() {
  const id = Deno.env.get('MP_PLAN_ID');
  if (id) { const r = await mp(`/preapproval_plan/${encodeURIComponent(id)}`); return r.ok ? r.body : null; }
  const reason = (Deno.env.get('MP_PLAN_REASON') ?? 'Primeros pasos | CMS').trim().toLowerCase();
  const r = await mp('/preapproval_plan/search?status=active&limit=50');
  const list: any[] = r.body?.results ?? [];
  return list.find((p) => String(p.reason ?? '').trim().toLowerCase() === reason) ?? null;
}

async function pushAlert(db: any, title: string, body: string) {
  const { data: cfg } = await db.from('push_config').select('secret').eq('id', 1).maybeSingle();
  if (!cfg?.secret) return;
  await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/push`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-push-secret': cfg.secret },
    body: JSON.stringify({ action: 'alert', title, body, tag: 'cobro' }), signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {});
}

// Guarda la suscripción y avisa al soporte si pasó a pausada/cancelada (solo cuando cambia el estado).
async function saveSub(db: any, preapproval: any) {
  const row = mapSub(preapproval);
  const { data: prev } = await db.from('billing_subscriptions').select('status').eq('id', row.id).maybeSingle();
  await db.from('billing_subscriptions').upsert(row);
  if (prev && prev.status !== row.status && (row.status === 'paused' || row.status === 'cancelled')) {
    await pushAlert(db, row.status === 'paused' ? 'Suscripción pausada' : 'Suscripción cancelada', `La suscripción de ${row.payer_email ?? 'el cliente'} quedó ${row.status === 'paused' ? 'pausada' : 'cancelada'}.`);
  }
  return row;
}
async function savePay(db: any, ap: any) {
  const row = mapPay(ap);
  const { data: prev } = await db.from('billing_payments').select('status').eq('id', row.id).maybeSingle();
  const { error } = await db.from('billing_payments').upsert(row);
  if (error) return null; // la suscripción todavía no está guardada: se reintenta con el próximo aviso
  if (row.status === 'rejected' && prev?.status !== 'rejected') await pushAlert(db, 'Cobro rechazado', `No se pudo cobrar la suscripción${row.amount ? ` (${row.amount} ${row.currency})` : ''}. Mercado Pago reintenta automáticamente.`);
  return row;
}

async function refreshSubscription(db: any, id: string) {
  const r = await mp(`/preapproval/${encodeURIComponent(id)}`); if (!r.ok || !r.body) return null;
  const planId = r.body.preapproval_plan_id, plan = await resolvePlan();
  if (plan && planId && plan.id !== planId) return null; // es de otro plan (otra marca): no es de este panel
  const sub = await saveSub(db, r.body);
  const pays = await mp(`/authorized_payments/search?preapproval_id=${encodeURIComponent(id)}`);
  for (const ap of pays.body?.results ?? []) await savePay(db, ap);
  return sub;
}

async function callerEmail(req: Request): Promise<string | null> {
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data, error } = await anon.auth.getUser();
  if (error || !data?.user?.email) return null;
  return data.user.email.toLowerCase();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(req) });
  if (req.method !== 'POST') return fail(req, 'Método no permitido', 405);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const url = new URL(req.url);
  let body: any = {}; try { body = await req.json(); } catch { /* sin cuerpo */ }

  // ── Aviso de Mercado Pago (no trae sesión) ──
  if (!body.action && (body.type || url.searchParams.get('type') || url.searchParams.get('topic'))) {
    const topic = String(body.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic'));
    const dataId = String(body.data?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '');
    if (!dataId) return json(req, { ok: true });
    const secret = Deno.env.get('MP_WEBHOOK_SECRET'), sig = req.headers.get('x-signature');
    let signature: boolean | null = null;
    if (secret && sig) signature = await signatureOk(secret, sig, req.headers.get('x-request-id') ?? '', dataId).catch(() => false);
    try {
      if (topic === 'subscription_preapproval') await refreshSubscription(db, dataId);
      else if (topic === 'subscription_authorized_payment') {
        const r = await mp(`/authorized_payments/${encodeURIComponent(dataId)}`);
        if (r.ok && r.body?.preapproval_id) {
          const known = await refreshSubscription(db, String(r.body.preapproval_id));
          if (known) await savePay(db, r.body);
        }
      }
    } catch { /* se responde 200 igual: Mercado Pago reintenta los 5xx sin parar */ }
    return json(req, { ok: true, signature });
  }

  // ── Acciones del panel ──
  const caller = await callerEmail(req);
  if (!caller) return fail(req, 'No autenticado', 401);
  const { data: me } = await db.from('team_members').select('role').eq('email', caller).maybeSingle();
  if (!me || me.role !== 'admin') return fail(req, 'Solo un administrador puede gestionar el cobro.', 403);
  if (!Deno.env.get('MP_ACCESS_TOKEN')) return fail(req, 'El cobro todavía no está conectado (falta cargar la clave de Mercado Pago).', 503);

  const action = String(body.action ?? '');
  if (action === 'config') {
    const plan = await resolvePlan();
    if (!plan) return fail(req, 'No se encontró el plan de suscripción en Mercado Pago.', 404);
    const a = plan.auto_recurring ?? {};
    return json(req, { ok: true, publicKey: Deno.env.get('MP_PUBLIC_KEY') ?? '', plan: { id: plan.id, reason: plan.reason, amount: a.transaction_amount, currency: a.currency_id ?? 'ARS', frequency: a.frequency, frequency_type: a.frequency_type } });
  }
  if (action === 'subscribe') {
    const token = String(body.card_token_id ?? ''), email = String(body.payer_email ?? '').trim().toLowerCase();
    if (!token) return fail(req, 'Falta la tarjeta.');
    if (!EMAIL_RE.test(email)) return fail(req, 'Ingresá un mail válido.');
    const { data: act } = await db.from('billing_subscriptions').select('id,status').in('status', ['authorized', 'pending']).limit(1);
    if (act && act.length) return fail(req, 'Ya hay una suscripción activa. Para cambiar la tarjeta, cancelala y volvé a suscribirte.', 409);
    const plan = await resolvePlan(); if (!plan) return fail(req, 'No se encontró el plan de suscripción en Mercado Pago.', 404);
    const a = plan.auto_recurring ?? {};
    const r = await mp('/preapproval', { method: 'POST', body: JSON.stringify({
      preapproval_plan_id: plan.id, reason: plan.reason, payer_email: email, card_token_id: token, status: 'authorized', back_url: PANEL,
      external_reference: `upsky-cms:${caller}`,
      auto_recurring: { frequency: a.frequency, frequency_type: a.frequency_type, transaction_amount: a.transaction_amount, currency_id: a.currency_id ?? 'ARS' },
    }) });
    if (!r.ok || !r.body?.id) return fail(req, `Mercado Pago no pudo crear la suscripción${r.body?.message ? ': ' + r.body.message : ''}.`, r.status === 400 ? 400 : 502);
    const sub = await saveSub(db, r.body);
    return json(req, { ok: true, subscription: sub });
  }
  if (action === 'cancel') {
    const { data: act } = await db.from('billing_subscriptions').select('id').in('status', ['authorized', 'pending', 'paused']).order('created_at', { ascending: false }).limit(1);
    if (!act || !act.length) return fail(req, 'No hay una suscripción para cancelar.', 404);
    const r = await mp(`/preapproval/${encodeURIComponent(act[0].id)}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) });
    if (!r.ok) return fail(req, 'Mercado Pago no pudo cancelar la suscripción.', 502);
    await saveSub(db, r.body);
    return json(req, { ok: true });
  }
  if (action === 'sync') {
    const { data: subs } = await db.from('billing_subscriptions').select('id').order('created_at', { ascending: false }).limit(5);
    for (const s of subs ?? []) await refreshSubscription(db, s.id);
    return json(req, { ok: true });
  }
  return fail(req, 'Acción desconocida.');
});
