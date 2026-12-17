-- UP SKY CMS · 026 · Estadísticas con rango de fechas (desde / hasta)
-- Dos funciones nuevas, iguales a analytics_summary y analytics_extra pero con un período elegido por fechas en vez de "últimos N días".
-- Las fechas son días de Argentina (inclusive las dos puntas). El período anterior que se usa para comparar es el de la misma duración
-- que termina justo antes del "desde". Máximo 366 días. Solo para el equipo (is_editor) y son conteos: no hay datos personales.
-- Las funciones de siempre (analytics_summary / analytics_extra) no se tocan.

create or replace function public.analytics_summary_range(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  tz         text := 'America/Argentina/Buenos_Aires';
  today      date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  since      timestamptz;
  until      timestamptz;
  prev_since timestamptz;
  res        jsonb;
begin
  if not public.is_editor() then raise exception 'no autorizado' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > today or p_to - p_from > 365 then
    raise exception 'rango de fechas inválido' using errcode = '22023';
  end if;
  since := p_from::timestamp at time zone tz;
  until := (p_to + 1)::timestamp at time zone tz;
  prev_since := since - (until - since);

  select jsonb_build_object(
    'days', p_to - p_from + 1, 'from', p_from, 'to', p_to,
    'views',    count(*) filter (where type = 'view'),
    'visitors', count(distinct session) filter (where type = 'view'),
    'whatsapp', count(*) filter (where type = 'whatsapp'),
    'cart',     count(*) filter (where type = 'cart')
  ) into res from public.analytics_events where created_at >= since and created_at < until;

  return res || jsonb_build_object(
    'daily', coalesce((select jsonb_agg(jsonb_build_object('d', day, 'views', v, 'whatsapp', w) order by day)
      from (select (created_at at time zone tz)::date as day,
                   count(*) filter (where type = 'view') as v, count(*) filter (where type = 'whatsapp') as w
            from public.analytics_events where created_at >= since and created_at < until group by 1) t), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('name', page, 'n', n) order by n desc)
      from (select page, count(*) n from public.analytics_events where type = 'view' and created_at >= since and created_at < until group by 1 order by 2 desc limit 8) t), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('name', target, 'n', n) order by n desc)
      from (select target, count(*) n from public.analytics_events where type = 'cart' and target is not null and created_at >= since and created_at < until group by 1 order by 2 desc limit 8) t), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('name', device, 'n', n) order by n desc)
      from (select coalesce(device, 'desconocido') as device, count(*) n from public.analytics_events where type = 'view' and created_at >= since and created_at < until group by 1) t), '[]'::jsonb),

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
            from public.analytics_events where created_at >= since and created_at < until group by session
            having bool_or(type = 'view')) s),

    'engage', (select jsonb_build_object(
        'sessions', count(*),
        'bounce',   count(*) filter (where nv = 1 and not acted),
        'multi',    count(*) filter (where nv > 1),
        'avg',      coalesce(round(avg(nv)::numeric, 1), 0))
      from (select session, count(*) filter (where type = 'view') as nv,
                   bool_or(type in ('cart', 'whatsapp')) as acted
            from public.analytics_events where created_at >= since and created_at < until group by session
            having bool_or(type = 'view')) s),

    'heat', coalesce((select jsonb_agg(jsonb_build_object('dow', dow, 'band', band, 'n', n) order by dow, band)
      from (select extract(dow from created_at at time zone tz)::int as dow,
                   (extract(hour from created_at at time zone tz)::int / 3) as band, count(*) as n
            from public.analytics_events where type = 'view' and created_at >= since and created_at < until group by 1, 2) t), '[]'::jsonb)
  );
end $$;
revoke all on function public.analytics_summary_range(date, date) from public, anon;
grant execute on function public.analytics_summary_range(date, date) to authenticated;

create or replace function public.analytics_extra_range(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  tz    text := 'America/Argentina/Buenos_Aires';
  today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  since timestamptz;
  until timestamptz;
begin
  if not public.is_editor() then raise exception 'no autorizado' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > today or p_to - p_from > 365 then
    raise exception 'rango de fechas inválido' using errcode = '22023';
  end if;
  since := p_from::timestamp at time zone tz;
  until := (p_to + 1)::timestamp at time zone tz;
  return jsonb_build_object(
    'sources', coalesce((select jsonb_agg(jsonb_build_object('name', source, 'n', n, 'acted', acted) order by n desc, source)
      from (select e.source, count(distinct e.session) as n,
                   count(distinct e.session) filter (where exists (
                     select 1 from public.analytics_events a
                     where a.session = e.session and a.type in ('cart', 'whatsapp') and a.created_at >= since and a.created_at < until)) as acted
            from public.analytics_events e
            where e.type = 'view' and e.source is not null and e.created_at >= since and e.created_at < until
            group by e.source order by 2 desc, 1 limit 8) t), '[]'::jsonb),
    'details', coalesce((select jsonb_agg(jsonb_build_object('page', page, 'name', target, 'n', n) order by n desc, target)
      from (select page, target, count(*) as n from public.analytics_events
            where type = 'detail' and target is not null and created_at >= since and created_at < until
            group by page, target order by 3 desc, 2 limit 8) t), '[]'::jsonb),
    'videos', coalesce((select jsonb_agg(jsonb_build_object('name', target, 'n', n) order by n desc, target)
      from (select target, count(*) as n from public.analytics_events
            where type = 'video' and target is not null and created_at >= since and created_at < until
            group by target order by 2 desc, 1 limit 8) t), '[]'::jsonb)
  );
end $$;
revoke all on function public.analytics_extra_range(date, date) from public, anon;
grant execute on function public.analytics_extra_range(date, date) to authenticated;
