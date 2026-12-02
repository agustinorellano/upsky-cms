-- UP SKY CMS · 14 · Estadísticas ampliadas
-- Reemplaza analytics_summary (mismas claves de antes) y agrega:
--   prev     visitas, visitantes, clics a WhatsApp y carritos del período anterior (de la misma duración)
--   since    fecha del primer evento registrado: el panel solo compara si el período anterior está completo
--   funnel   recorrido por visitas (sesiones): visitaron → miraron productos → agregaron al carrito → pidieron por WhatsApp
--   engage   rebote (una sola página y ningún clic a WhatsApp ni carrito), visitas con más de una página, y páginas promedio por visita
--   heat     visitas por día de la semana (0 = domingo) y franja de 3 horas, en hora de Argentina
-- Sigue siendo solo para el equipo (is_editor) y no expone datos personales: todo son conteos.
-- Nota: la definición vigente en la base (con is_editor) difería de la del archivo 003; esta es la que rige.

create or replace function public.analytics_summary(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  d          int := least(greatest(coalesce(p_days, 30), 1), 365);
  since      timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
  prev_since timestamptz := now() - make_interval(days => 2 * least(greatest(coalesce(p_days, 30), 1), 365));
  tz         text := 'America/Argentina/Buenos_Aires';
  res        jsonb;
begin
  if not public.is_editor() then raise exception 'no autorizado' using errcode = '42501'; end if;

  select jsonb_build_object(
    'days', d,
    'views',    count(*) filter (where type = 'view'),
    'visitors', count(distinct session) filter (where type = 'view'),
    'whatsapp', count(*) filter (where type = 'whatsapp'),
    'cart',     count(*) filter (where type = 'cart')
  ) into res from public.analytics_events where created_at >= since;

  return res || jsonb_build_object(
    'daily', coalesce((select jsonb_agg(jsonb_build_object('d', day, 'views', v, 'whatsapp', w) order by day)
      from (select (created_at at time zone tz)::date as day,
                   count(*) filter (where type = 'view') as v, count(*) filter (where type = 'whatsapp') as w
            from public.analytics_events where created_at >= since group by 1) t), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('name', page, 'n', n) order by n desc)
      from (select page, count(*) n from public.analytics_events where type = 'view' and created_at >= since group by 1 order by 2 desc limit 8) t), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('name', target, 'n', n) order by n desc)
      from (select target, count(*) n from public.analytics_events where type = 'cart' and target is not null and created_at >= since group by 1 order by 2 desc limit 8) t), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('name', device, 'n', n) order by n desc)
      from (select coalesce(device, 'desconocido') as device, count(*) n from public.analytics_events where type = 'view' and created_at >= since group by 1) t), '[]'::jsonb),

    'since', (select min(created_at) from public.analytics_events),

    'prev', (select jsonb_build_object(
        'views',    count(*) filter (where type = 'view'),
        'visitors', count(distinct session) filter (where type = 'view'),
        'whatsapp', count(*) filter (where type = 'whatsapp'),
        'cart',     count(*) filter (where type = 'cart'))
      from public.analytics_events where created_at >= prev_since and created_at < since),

    'funnel', (select jsonb_build_object(
        'visitors', count(*),
        'shop',     count(*) filter (where shop or carted or wa),
        'cart',     count(*) filter (where carted),
        'whatsapp', count(*) filter (where wa))
      from (select session,
                   bool_or(type = 'view' and page in ('catalogo', 'producto', 'negocios')) as shop,
                   bool_or(type = 'cart') as carted,
                   bool_or(type = 'whatsapp') as wa
            from public.analytics_events where created_at >= since group by session
            having bool_or(type = 'view')) s),

    'engage', (select jsonb_build_object(
        'sessions', count(*),
        'bounce',   count(*) filter (where nv = 1 and not acted),
        'multi',    count(*) filter (where nv > 1),
        'avg',      coalesce(round(avg(nv)::numeric, 1), 0))
      from (select session, count(*) filter (where type = 'view') as nv,
                   bool_or(type in ('cart', 'whatsapp')) as acted
            from public.analytics_events where created_at >= since group by session
            having bool_or(type = 'view')) s),

    'heat', coalesce((select jsonb_agg(jsonb_build_object('dow', dow, 'band', band, 'n', n) order by dow, band)
      from (select extract(dow from created_at at time zone tz)::int as dow,
                   (extract(hour from created_at at time zone tz)::int / 3) as band, count(*) as n
            from public.analytics_events where type = 'view' and created_at >= since group by 1, 2) t), '[]'::jsonb)
  );
end $$;
revoke all on function public.analytics_summary(integer) from public, anon;
grant execute on function public.analytics_summary(integer) to authenticated;
