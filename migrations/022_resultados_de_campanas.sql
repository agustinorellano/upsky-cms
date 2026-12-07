-- 022 · Resultados de campañas (Marketing → Resultados)
-- campaign_results(p_days): junta las visitas de la web con las campañas de Links y QR. Una "visita" es una sesión que vio el sitio;
-- la campaña y el origen se guardan en la primera vista de cada sesión (ver 015 y 016). "Actuó" = esa misma sesión hizo clic a WhatsApp
-- o agregó algo al carrito. Devuelve, para el período pedido y el anterior (para comparar):
--   total / with_campaign / prev   totales de visitas y de visitas que actuaron
--   campaigns                      por campaña: visitas, clics a WhatsApp, carritos, actuaron, y lo mismo del período anterior
--   channels                       por origen (utm_source) entre las visitas de campañas
--   daily                          visitas por día de campañas (hora de Argentina)
-- Solo la leen el administrador y el editor.

create or replace function public.campaign_results(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  d integer := least(greatest(coalesce(p_days, 30), 1), 365);
  since timestamptz := now() - make_interval(days => d);
  since_prev timestamptz := now() - make_interval(days => d * 2);
  r jsonb;
begin
  if not public.is_editor() then raise exception 'no autorizado' using errcode = '42501'; end if;
  with s as (
    select e.session,
           min(e.created_at) as first_at,
           max(e.created_at) as last_at,
           (array_agg(e.campaign) filter (where e.campaign is not null))[1] as campaign,
           (array_agg(e.source) filter (where e.source is not null))[1] as source,
           bool_or(e.type = 'whatsapp') as wa,
           bool_or(e.type = 'cart') as cart
    from public.analytics_events e
    where e.created_at >= since_prev
    group by e.session
    having bool_or(e.type = 'view')
  ), c as (
    select s.*, (s.wa or s.cart) as acted, (s.first_at >= since) as cur from s
  )
  select jsonb_build_object(
    'days', d,
    'since', since,
    'total', (select jsonb_build_object('visits', count(*), 'acted', count(*) filter (where acted), 'wa', count(*) filter (where wa), 'cart', count(*) filter (where cart)) from c where cur),
    'with_campaign', (select jsonb_build_object('visits', count(*), 'acted', count(*) filter (where acted)) from c where cur and campaign is not null),
    'prev', (select jsonb_build_object('visits', count(*), 'acted', count(*) filter (where acted), 'campaign_visits', count(*) filter (where campaign is not null), 'campaign_acted', count(*) filter (where campaign is not null and acted)) from c where not cur),
    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object('campaign', t.campaign, 'visits', t.visits, 'wa', t.wa, 'cart', t.cart, 'acted', t.acted, 'prev_visits', t.prev_visits, 'prev_acted', t.prev_acted, 'last', t.last_at) order by t.visits desc, t.campaign)
      from (select campaign,
                   count(*) filter (where cur) as visits,
                   count(*) filter (where cur and wa) as wa,
                   count(*) filter (where cur and cart) as cart,
                   count(*) filter (where cur and acted) as acted,
                   count(*) filter (where not cur) as prev_visits,
                   count(*) filter (where not cur and acted) as prev_acted,
                   max(last_at) as last_at
            from c where campaign is not null group by campaign) t
      where t.visits > 0 or t.prev_visits > 0), '[]'::jsonb),
    'channels', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.source, 'visits', t.visits, 'acted', t.acted) order by t.visits desc, t.source)
      from (select source, count(*) as visits, count(*) filter (where acted) as acted
            from c where cur and campaign is not null and source is not null group by source order by 2 desc, 1 limit 8) t), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('d', to_char(t.day, 'YYYY-MM-DD'), 'visits', t.n) order by t.day)
      from (select (first_at at time zone 'America/Argentina/Buenos_Aires')::date as day, count(*) as n
            from c where cur and campaign is not null group by 1) t), '[]'::jsonb)
  ) into r;
  return r;
end
$$;
revoke all on function public.campaign_results(integer) from public, anon;
grant execute on function public.campaign_results(integer) to authenticated;
