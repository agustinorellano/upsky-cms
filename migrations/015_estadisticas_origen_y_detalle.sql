-- UP SKY CMS · 15 · Estadísticas: de dónde llegan, qué ven en detalle y resumen semanal
--
-- 1) analytics_events: columna "source" (de dónde llega la visita; solo se guarda en la primera visita de cada
--    sesión, y es el dominio de origen o la etiqueta utm_source, nunca la dirección completa) y dos tipos nuevos:
--      detail  se abrió la ficha de un producto o de un evento (target = nombre)
--      video   un video de Comunidad llegó a verse (target = título). Los videos arrancan solos al aparecer en pantalla.
-- 2) analytics_extra(p_days): origen de las visitas (con cuántas terminaron en carrito o WhatsApp), lo más visto
--    en detalle y los videos más vistos. Solo para el equipo. Son conteos: no hay datos personales.
-- 3) Resumen semanal: los lunes a las 9:00 (Argentina) llega una notificación con cómo le fue al sitio.
--    Cada persona puede apagarla en los ajustes de avisos (preferencia "resumen").

alter table public.analytics_events add column if not exists source text;
alter table public.analytics_events drop constraint if exists analytics_events_source_check;
alter table public.analytics_events add constraint analytics_events_source_check
  check (source is null or (char_length(source) between 1 and 40 and source ~ '^[a-z0-9._:-]+$'));
alter table public.analytics_events drop constraint if exists analytics_events_type_check;
alter table public.analytics_events add constraint analytics_events_type_check
  check (type in ('view', 'whatsapp', 'cart', 'detail', 'video'));

create or replace function public.analytics_extra(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
begin
  if not public.is_editor() then raise exception 'no autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'sources', coalesce((select jsonb_agg(jsonb_build_object('name', source, 'n', n, 'acted', acted) order by n desc, source)
      from (select e.source, count(distinct e.session) as n,
                   count(distinct e.session) filter (where exists (
                     select 1 from public.analytics_events a
                     where a.session = e.session and a.type in ('cart', 'whatsapp') and a.created_at >= since)) as acted
            from public.analytics_events e
            where e.type = 'view' and e.source is not null and e.created_at >= since
            group by e.source order by 2 desc, 1 limit 8) t), '[]'::jsonb),
    'details', coalesce((select jsonb_agg(jsonb_build_object('page', page, 'name', target, 'n', n) order by n desc, target)
      from (select page, target, count(*) as n from public.analytics_events
            where type = 'detail' and target is not null and created_at >= since
            group by page, target order by 3 desc, 2 limit 8) t), '[]'::jsonb),
    'videos', coalesce((select jsonb_agg(jsonb_build_object('name', target, 'n', n) order by n desc, target)
      from (select target, count(*) as n from public.analytics_events
            where type = 'video' and target is not null and created_at >= since
            group by target order by 2 desc, 1 limit 8) t), '[]'::jsonb)
  );
end $$;
revoke all on function public.analytics_extra(integer) from public, anon;
grant execute on function public.analytics_extra(integer) to authenticated;

-- Resumen semanal: arma el texto con la última semana contra la anterior y avisa a quienes lo tengan activado.
create or replace function public.push_digest() returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare
  sec text; tz text := 'America/Argentina/Buenos_Aires';
  v int; pv int; wa int; ca int; first_ev timestamptz; top_page text; top_src text; body text; delta text := '';
begin
  if not exists (select 1 from public.push_subscriptions) then return; end if;
  select secret into sec from public.push_config where id = 1;
  if sec is null then return; end if;
  select count(*) filter (where created_at >= now() - interval '7 days' and type = 'view'),
         count(*) filter (where created_at >= now() - interval '7 days' and type = 'whatsapp'),
         count(*) filter (where created_at >= now() - interval '7 days' and type = 'cart'),
         count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days' and type = 'view'),
         min(created_at)
    into v, wa, ca, pv, first_ev from public.analytics_events;
  if v = 0 then return; end if;                         -- sin visitas no se molesta a nadie
  if first_ev <= now() - interval '14 days' and pv >= 10 then
    delta := ' (' || case when v >= pv then '+' else '' end || round((v - pv)::numeric / pv * 100) || '%)';
  end if;
  select case page when 'inicio' then 'el inicio' when 'catalogo' then 'el catálogo' when 'negocios' then 'Para negocios'
               when 'eventos' then 'Eventos' when 'producto' then 'el producto' when 'evento' then 'un evento' else page end
    into top_page from public.analytics_events where type = 'view' and created_at >= now() - interval '7 days'
    group by page order by count(*) desc limit 1;
  select source into top_src from public.analytics_events
    where type = 'view' and source is not null and created_at >= now() - interval '7 days'
    group by source order by count(distinct session) desc limit 1;
  body := v || ' visitas' || delta || ' · ' || wa || ' a WhatsApp · ' || ca || ' al carrito. Lo más visto: ' || top_page || '.'
          || case when top_src is not null and top_src <> 'directo' then ' Llegan sobre todo desde ' || top_src || '.' else '' end;
  insert into public.push_log (key, kind) values ('digest:' || to_char(now() at time zone tz, 'IYYY-IW'), 'resumen') on conflict do nothing;
  if not found then return; end if;                     -- ya se mandó esta semana
  perform net.http_post(
    url := 'https://stwyjbxmkwgwjwmctpki.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec),
    body := jsonb_build_object('action', 'digest', 'title', 'Tu semana en el sitio', 'body', left(body, 200)));
exception when others then
  return;
end $$;
revoke all on function public.push_digest() from public, anon, authenticated;
select cron.unschedule('push-digest') where exists (select 1 from cron.job where jobname = 'push-digest');
select cron.schedule('push-digest', '0 12 * * 1', 'select public.push_digest()');   -- lunes 9:00 en Argentina (12:00 UTC)
