-- UP SKY CMS · 13 · Límites a los eventos públicos (analytics_events)
--
-- Contexto: el sitio registra visitas y clics con la clave pública de Supabase, así que cualquiera podría escribir filas.
-- Capa 1 (ya existía desde la migración 003): restricciones de tipo, dispositivo y largos de texto.
-- Capa 2 (esta migración): tope de 5.000 eventos por día (hora de Argentina). Pasado el tope, los eventos se
--          descartan en silencio (el visitante no ve ningún error) y se avisa una vez al soporte.
-- Capa 3 (esta migración): se borran los eventos de más de 180 días, todos los días.
-- Con el tráfico actual (unos 30 eventos por día) el tope no se nota.

-- Contador por día. Nadie del sitio lo lee ni lo escribe: solo el disparador de abajo.
create table if not exists public.analytics_budget (
  day  date primary key,
  n    int  not null default 0
);
alter table public.analytics_budget enable row level security;
revoke all on public.analytics_budget from anon, authenticated;

-- Capa 2: tope diario
create or replace function public.analytics_cap() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Argentina/Buenos_Aires')::date; got int;
begin
  insert into public.analytics_budget as b (day, n) values (d, 1)
    on conflict (day) do update set n = b.n + 1 where b.n < 5000
    returning n into got;
  if got is null then return null; end if;       -- tope alcanzado: se descarta el evento, sin error
  if got = 5000 then
    perform public.push_alert('cap:' || d, 'Tope diario de eventos alcanzado', 'El sitio registró 5.000 eventos hoy. Si no es un día de mucha actividad, puede ser tráfico falso.');
  end if;
  return new;
exception when others then
  return new;                                    -- ante cualquier falla propia, nunca se pierde un evento legítimo
end $$;
revoke all on function public.analytics_cap() from public, anon, authenticated;
drop trigger if exists analytics_cap on public.analytics_events;
create trigger analytics_cap before insert on public.analytics_events
  for each row execute function public.analytics_cap();

-- Capa 3: limpieza diaria (eventos de más de 180 días y contadores de más de 60 días)
create or replace function public.analytics_limpieza() returns void
language sql security definer set search_path = public as $$
  delete from public.analytics_events where created_at < now() - interval '180 days';
  delete from public.analytics_budget where day < current_date - 60;
$$;
revoke all on function public.analytics_limpieza() from public, anon, authenticated;
select cron.unschedule('analytics-limpieza') where exists (select 1 from cron.job where jobname = 'analytics-limpieza');
select cron.schedule('analytics-limpieza', '45 6 * * *', 'select public.analytics_limpieza()');
