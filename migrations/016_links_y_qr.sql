-- UP SKY CMS · 16 · Marketing: links y QR guardados, con medición de visitas
--
-- 1) marketing_links: cada link o QR que el equipo genera queda guardado (qué comparte, en qué canal, con qué
--    etiqueta de campaña). El equipo (administrador o editor) los crea, edita y borra.
-- 2) analytics_events.campaign: etiqueta de campaña (utm_campaign) de la primera visita de cada sesión. Es solo la
--    etiqueta que generó el panel (nombre-código), nunca datos de la persona.
-- 3) links_stats(p_days): por campaña, cuántas visitas trajo y cuántas terminaron en carrito o WhatsApp.

-- 1) Links guardados
create table if not exists public.marketing_links (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  created_by  text,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  kind        text not null check (kind in ('pagina', 'producto', 'evento')),
  ref         text check (ref is null or char_length(ref) <= 80),
  path        text not null check (char_length(path) <= 300 and path ~ '^/[A-Za-z0-9._~%/#-]*$'),
  channel     text not null check (channel ~ '^[a-z0-9_-]{1,30}$'),
  campaign    text not null unique check (campaign ~ '^[a-z0-9_-]{3,40}$'),
  archived    boolean not null default false
);
create index if not exists marketing_links_created on public.marketing_links (created_at desc);
alter table public.marketing_links enable row level security;
revoke all on public.marketing_links from anon;
drop policy if exists "equipo lee links" on public.marketing_links;
create policy "equipo lee links" on public.marketing_links for select to authenticated using (public.is_editor());
drop policy if exists "equipo crea links" on public.marketing_links;
create policy "equipo crea links" on public.marketing_links for insert to authenticated with check (public.is_editor());
drop policy if exists "equipo edita links" on public.marketing_links;
create policy "equipo edita links" on public.marketing_links for update to authenticated using (public.is_editor()) with check (public.is_editor());
drop policy if exists "equipo borra links" on public.marketing_links;
create policy "equipo borra links" on public.marketing_links for delete to authenticated using (public.is_editor());

-- Quién lo creó: lo completa la base con la sesión (no se puede falsear desde el panel)
create or replace function public.marketing_links_who() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_by := lower(coalesce(auth.jwt() ->> 'email', '')); end if;
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.campaign := old.campaign; new.created_at := old.created_at; end if;
  return new;
end $$;
revoke all on function public.marketing_links_who() from public, anon, authenticated;
drop trigger if exists marketing_links_who on public.marketing_links;
create trigger marketing_links_who before insert or update on public.marketing_links
  for each row execute function public.marketing_links_who();

-- 2) Campaña en los eventos
alter table public.analytics_events add column if not exists campaign text;
alter table public.analytics_events drop constraint if exists analytics_events_campaign_check;
alter table public.analytics_events add constraint analytics_events_campaign_check
  check (campaign is null or campaign ~ '^[a-z0-9_-]{1,40}$');
create index if not exists analytics_events_campaign on public.analytics_events (campaign) where campaign is not null;

-- 3) Medición por campaña
create or replace function public.links_stats(p_days integer default 365)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 365), 1), 730));
begin
  if not public.is_editor() then raise exception 'no autorizado' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('campaign', campaign, 'visits', visits, 'acted', acted, 'last', last_at) order by visits desc)
    from (select e.campaign, count(distinct e.session) as visits,
                 count(distinct e.session) filter (where exists (
                   select 1 from public.analytics_events a
                   where a.session = e.session and a.type in ('cart', 'whatsapp') and a.created_at >= since)) as acted,
                 max(e.created_at) as last_at
          from public.analytics_events e
          where e.type = 'view' and e.campaign is not null and e.created_at >= since
          group by e.campaign) t), '[]'::jsonb);
end $$;
revoke all on function public.links_stats(integer) from public, anon;
grant execute on function public.links_stats(integer) to authenticated;
