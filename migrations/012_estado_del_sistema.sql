-- UP SKY CMS · 12 · Estado del sistema: monitoreo, errores del panel y avisos al soporte
--
-- Qué hace:
--   1) health_checks: cada 5 minutos la función "salud" prueba el sitio, el panel, la base, el contenido público y los
--      archivos, y anota el resultado. El administrador del cliente ve el estado en "Estado del sitio".
--   2) app_errors: los errores de JavaScript que ocurren en el panel se registran (agrupados, sin repetir) con la
--      función report_error. Solo la cuenta de soporte los ve: el cliente no necesita ver código.
--   3) push_alert: avisa por notificación al soporte cuando algo se cae o aparece un error nuevo.
--   4) Limpieza diaria: no se acumulan datos viejos.
-- Todo es aditivo: no toca tablas ni funciones existentes (salvo reutilizar push_log y push_config).

-- 0) ¿Es soporte? (cuenta de la agencia)
create or replace function public.is_support() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_support from public.team_members where email = lower(coalesce(auth.jwt() ->> 'email', ''))), false)
$$;
revoke all on function public.is_support() from public, anon;
grant execute on function public.is_support() to authenticated;

-- 1) Chequeos de salud (los escribe solo la función "salud", con la clave de servicio)
create table if not exists public.health_checks (
  id          bigint generated always as identity primary key,
  checked_at  timestamptz not null default now(),
  target      text not null check (target in ('sitio', 'panel', 'base', 'contenido', 'archivos')),
  ok          boolean not null,
  status      int,
  ms          int,
  detail      text check (length(detail) <= 200)
);
create index if not exists health_checks_target_time on public.health_checks (target, checked_at desc);
alter table public.health_checks enable row level security;
drop policy if exists "admin lee estado" on public.health_checks;
create policy "admin lee estado" on public.health_checks for select to authenticated using (public.is_admin());
revoke insert, update, delete, truncate on public.health_checks from anon, authenticated;
revoke all on public.health_checks from anon;

-- 2) Errores del panel (agrupados por huella: mismo mensaje + misma pantalla = una fila con contador)
create table if not exists public.app_errors (
  id           bigint generated always as identity primary key,
  fingerprint  text not null unique,
  message      text not null check (length(message) between 1 and 300),
  stack        text check (length(stack) <= 2000),
  view         text check (length(view) <= 40),
  url          text check (length(url) <= 200),
  who          text,
  count        int  not null default 1,
  first_seen   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  resolved     boolean not null default false
);
create index if not exists app_errors_open on public.app_errors (resolved, last_seen desc);
alter table public.app_errors enable row level security;
drop policy if exists "soporte lee errores" on public.app_errors;
create policy "soporte lee errores" on public.app_errors for select to authenticated using (public.is_support());
drop policy if exists "soporte resuelve errores" on public.app_errors;
create policy "soporte resuelve errores" on public.app_errors for update to authenticated
  using (public.is_support()) with check (public.is_support());
revoke insert, delete, truncate on public.app_errors from anon, authenticated;
revoke all on public.app_errors from anon;
-- el soporte solo puede cambiar "resolved"
revoke update on public.app_errors from authenticated;
grant update (resolved) on public.app_errors to authenticated;

-- 3) Aviso al soporte (máximo uno por clave y por hora; nunca rompe a quien llama)
create or replace function public.push_alert(p_key text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare sec text; ins int;
begin
  select secret into sec from public.push_config where id = 1;
  if sec is null then return; end if;
  insert into public.push_log (key, kind)
    values ('alert:' || left(p_key, 80) || ':' || to_char(now() at time zone 'utc', 'YYYYMMDDHH24'), 'sistema')
    on conflict do nothing;
  get diagnostics ins = row_count;
  if ins = 0 then return; end if;
  perform net.http_post(
    url := 'https://stwyjbxmkwgwjwmctpki.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec),
    body := jsonb_build_object('action', 'alert', 'title', left(p_title, 80), 'body', left(p_body, 160), 'tag', 'sistema'));
exception when others then
  return;
end $$;
revoke all on function public.push_alert(text, text, text) from public, anon, authenticated;

-- 4) Registrar un error del panel. Lo llama el panel con la sesión del equipo.
--    Defensas: solo equipo (editor/administrador), textos recortados, tope general (40 por 10 minutos) y sin
--    levantar excepciones (un error al informar un error no debe causar otro).
create or replace function public.report_error(p_message text, p_stack text default null, p_view text default null, p_url text default null)
returns void language plpgsql security definer set search_path = public as $$
declare msg text; fp text; was_new boolean;
begin
  if not public.is_editor() then return; end if;
  msg := left(btrim(coalesce(p_message, '')), 300);
  if msg = '' then return; end if;
  if (select count(*) from public.app_errors where last_seen > now() - interval '10 minutes') >= 40 then return; end if;
  fp := md5(msg || '|' || coalesce(left(p_view, 40), ''));
  select not exists (select 1 from public.app_errors where fingerprint = fp and not resolved) into was_new;
  insert into public.app_errors (fingerprint, message, stack, view, url, who)
    values (fp, msg, left(p_stack, 2000), left(p_view, 40), left(p_url, 200), lower(coalesce(auth.jwt() ->> 'email', '')))
  on conflict (fingerprint) do update
    set count = public.app_errors.count + 1, last_seen = now(), resolved = false,
        stack = coalesce(excluded.stack, public.app_errors.stack);
  if was_new then
    perform public.push_alert('err:' || fp, 'Error nuevo en el panel', left(msg, 120));
  end if;
exception when others then
  return;
end $$;
revoke all on function public.report_error(text, text, text, text) from public, anon;
grant execute on function public.report_error(text, text, text, text) to authenticated;

-- 5) Cron: chequeo cada 5 minutos y limpieza diaria
create or replace function public.salud_run() returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare sec text;
begin
  select secret into sec from public.push_config where id = 1;
  if sec is null then return; end if;
  perform net.http_post(
    url := 'https://stwyjbxmkwgwjwmctpki.supabase.co/functions/v1/salud',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec),
    body := '{}'::jsonb);
exception when others then
  return;
end $$;
revoke all on function public.salud_run() from public, anon, authenticated;

create or replace function public.estado_limpieza() returns void
language sql security definer set search_path = public as $$
  delete from public.health_checks where checked_at < now() - interval '14 days';
  delete from public.app_errors where resolved and last_seen < now() - interval '30 days';
  delete from public.app_errors where last_seen < now() - interval '90 days';
$$;
revoke all on function public.estado_limpieza() from public, anon, authenticated;

select cron.unschedule('salud-run') where exists (select 1 from cron.job where jobname = 'salud-run');
select cron.schedule('salud-run', '*/5 * * * *', 'select public.salud_run()');
select cron.unschedule('estado-limpieza') where exists (select 1 from cron.job where jobname = 'estado-limpieza');
select cron.schedule('estado-limpieza', '30 6 * * *', 'select public.estado_limpieza()');
