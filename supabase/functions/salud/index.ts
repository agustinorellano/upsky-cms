// UP SKY CMS · chequeo de salud (lo dispara pg_cron cada 5 minutos).
//
// Prueba cinco cosas y guarda el resultado en health_checks:
//   sitio      la web pública responde
//   panel      el panel responde
//   base       la base de datos responde
//   contenido  el sitio puede leer el contenido público (lo que ve cualquier visitante)
//   archivos   el almacenamiento de fotos y videos responde
// Si algo falla dos veces seguidas, avisa por notificación a la cuenta de soporte (una vez por hora y por problema)
// y avisa de nuevo cuando se recupera.
//
// Seguridad: solo acepta el secreto interno de push_config en x-push-secret (lo conocen la base y las funciones).
// Despliegue: supabase functions deploy salud --no-verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE = 'https://upsky-energydrink.vercel.app/';
const PANEL = 'https://upsky-cms.vercel.app/';
const TIMEOUT_MS = 8000;
const NAMES: Record<string, string> = { sitio: 'El sitio web', panel: 'El panel', base: 'La base de datos', contenido: 'El contenido del sitio', archivos: 'Las fotos y videos' };

type Check = { target: string; ok: boolean; status: number | null; ms: number; detail: string | null };

const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};

async function timed(target: string, fn: () => Promise<{ ok: boolean; status?: number; detail?: string }>): Promise<Check> {
  const t0 = Date.now();
  try {
    const r = await fn();
    return { target, ok: r.ok, status: r.status ?? null, ms: Date.now() - t0, detail: r.ok ? null : (r.detail ?? 'Respuesta inesperada').slice(0, 200) };
  } catch (e) {
    return { target, ok: false, status: null, ms: Date.now() - t0, detail: String((e as Error)?.message ?? e).slice(0, 200) };
  }
}

const get = (url: string, headers: HeadersInit = {}) =>
  fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  const url = Deno.env.get('SUPABASE_URL')!;
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: cfg } = await db.from('push_config').select('secret').eq('id', 1).maybeSingle();
  const given = req.headers.get('x-push-secret') ?? '';
  if (!cfg?.secret || !given || !same(given, cfg.secret)) return new Response('No autorizado', { status: 401 });

  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const checks = await Promise.all([
    timed('sitio', async () => { const r = await get(SITE); const t = r.ok ? await r.text() : ''; return { ok: r.ok && /<html/i.test(t), status: r.status, detail: `HTTP ${r.status}` }; }),
    timed('panel', async () => { const r = await get(PANEL); const t = r.ok ? await r.text() : ''; return { ok: r.ok && /<html/i.test(t), status: r.status, detail: `HTTP ${r.status}` }; }),
    timed('base', async () => { const { error } = await db.from('items').select('id').limit(1); return { ok: !error, detail: error?.message }; }),
    timed('contenido', async () => {
      const r = await get(`${url}/rest/v1/items?select=id&limit=1`, { apikey: anon, Authorization: `Bearer ${anon}` });
      const j = r.ok ? await r.json() : null;
      return { ok: r.ok && Array.isArray(j), status: r.status, detail: `HTTP ${r.status}` };
    }),
    timed('archivos', async () => { const { data, error } = await db.storage.listBuckets(); return { ok: !error && Array.isArray(data), detail: error?.message }; }),
  ]);

  // Resultado anterior de cada chequeo (antes de guardar el nuevo)
  const prev: Record<string, boolean | null> = {};
  for (const c of checks) {
    const { data } = await db.from('health_checks').select('ok').eq('target', c.target).order('checked_at', { ascending: false }).limit(1);
    prev[c.target] = data && data.length ? data[0].ok : null;
  }
  await db.from('health_checks').insert(checks);

  // Avisos: caída confirmada (falló ahora y la vez anterior) y recuperación
  const hour = new Date().toISOString().slice(0, 13).replace(/\D/g, '');
  const alerts: { title: string; body: string }[] = [];
  for (const c of checks) {
    if (!c.ok && prev[c.target] === false) {
      const { data: ins } = await db.from('push_log').insert({ key: `down:${c.target}:${hour}`, kind: 'sistema' }).select('key');
      if (ins && ins.length) alerts.push({ title: `${NAMES[c.target]} no responde`, body: c.detail ? `Detalle: ${c.detail}` : 'Falló dos chequeos seguidos.' });
    }
    if (c.ok && prev[c.target] === false) {
      const { data: ins } = await db.from('push_log').insert({ key: `up:${c.target}:${Date.now()}`, kind: 'sistema' }).select('key');
      if (ins && ins.length) alerts.push({ title: `${NAMES[c.target]} volvió a funcionar`, body: 'El problema se resolvió.' });
    }
  }
  for (const a of alerts) {
    await fetch(`${url}/functions/v1/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-push-secret': cfg.secret },
      body: JSON.stringify({ action: 'alert', title: a.title, body: a.body, tag: 'sistema' }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {});
  }
  return new Response(JSON.stringify({ ok: true, failing: checks.filter((c) => !c.ok).map((c) => c.target), alerts: alerts.length }), { headers: { 'Content-Type': 'application/json' } });
});
