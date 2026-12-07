-- 023 · Notificaciones push agendadas (Marketing → Avisos y newsletter → Notificaciones)
-- El equipo agenda un aviso (título, mensaje, día y hora, y si se repite) y llega a los dispositivos del equipo que tengan
-- las notificaciones activadas y no hayan apagado "Avisos agendados". Cada minuto pg_cron mira si hay alguno vencido y, solo
-- entonces, llama a la función "push" (acción "scheduled", con el secreto interno). Nadie de afuera puede leer ni agendar.

create table if not exists public.push_scheduled (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(btrim(title)) between 1 and 80),
  body        text not null default '' check (length(body) <= 160),
  send_at     timestamptz not null,
  repeat      text not null default 'none' check (repeat in ('none', 'daily', 'weekly')),
  status      text not null default 'pending' check (status in ('pending', 'sent', 'cancelled')),
  created_by  text not null check (created_by = lower(created_by)),
  created_at  timestamptz not null default now(),
  last_sent_at timestamptz
);
create index if not exists push_scheduled_due on public.push_scheduled (send_at) where status = 'pending';

alter table public.push_scheduled enable row level security;
revoke all on table public.push_scheduled from anon;
drop policy if exists "equipo ve los avisos agendados" on public.push_scheduled;
create policy "equipo ve los avisos agendados" on public.push_scheduled for select to authenticated using (public.is_editor());
drop policy if exists "equipo agenda avisos" on public.push_scheduled;
create policy "equipo agenda avisos" on public.push_scheduled for insert to authenticated
  with check (public.is_editor() and created_by = lower(coalesce(auth.jwt() ->> 'email', '')) and status = 'pending'
              and (select count(*) from public.push_scheduled where status = 'pending') < 50);
drop policy if exists "equipo cambia los avisos agendados" on public.push_scheduled;
create policy "equipo cambia los avisos agendados" on public.push_scheduled for update to authenticated using (public.is_editor()) with check (public.is_editor());
drop policy if exists "equipo borra los avisos agendados" on public.push_scheduled;
create policy "equipo borra los avisos agendados" on public.push_scheduled for delete to authenticated using (public.is_editor());
-- lo que se manda y cuándo no se cambia a escondidas: solo se puede cancelar (o reactivar un cancelado con fecha nueva)
revoke update on table public.push_scheduled from authenticated;
grant update (status, send_at, title, body, repeat) on table public.push_scheduled to authenticated;

-- Toma los avisos vencidos, los marca (los que se repiten pasan a su próxima fecha futura) y los devuelve. Solo la función "push" la usa.
create or replace function public.push_claim_due() returns setof public.push_scheduled
language sql security definer set search_path = public as $$
  update public.push_scheduled p set
    last_sent_at = now(),
    status = case when p.repeat = 'none' then 'sent' else 'pending' end,
    send_at = case p.repeat
      when 'daily'  then p.send_at + (ceil(extract(epoch from (now() - p.send_at)) / 86400.0)::int + case when now() = p.send_at then 1 else 0 end) * interval '1 day'
      when 'weekly' then p.send_at + (ceil(extract(epoch from (now() - p.send_at)) / 604800.0)::int + case when now() = p.send_at then 1 else 0 end) * interval '7 days'
      else p.send_at end
  where p.status = 'pending' and p.send_at <= now()
  returning p.*;
$$;
revoke all on function public.push_claim_due() from public, anon, authenticated;

-- Cada minuto: si hay algo vencido y hay dispositivos, avisa a la función
create or replace function public.push_scheduled_run() returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare sec text;
begin
  if not exists (select 1 from public.push_scheduled where status = 'pending' and send_at <= now()) then return; end if;
  select secret into sec from public.push_config where id = 1;
  if sec is null then return; end if;
  perform net.http_post(
    url := 'https://stwyjbxmkwgwjwmctpki.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec),
    body := '{"action":"scheduled"}'::jsonb);
end $$;
revoke all on function public.push_scheduled_run() from public, anon, authenticated;
select cron.unschedule('push-agendados') where exists (select 1 from cron.job where jobname = 'push-agendados');
select cron.schedule('push-agendados', '* * * * *', 'select public.push_scheduled_run()');
