-- 021 · Newsletter: popup de la web y lista de suscriptores
--
-- newsletter_subscribers  los mails que deja la gente en el popup. Es PRIVADA: la web (visitantes) solo puede agregar,
--                         a través de la función newsletter_subscribe; nadie de afuera puede leer la lista. Leen y borran
--                         el administrador y el editor del panel.
-- newsletter_subscribe()  agrega un mail (en minúsculas, sin repetir). Responde siempre "ok" aunque ya estuviera, para que
--                         nadie pueda averiguar quién está suscripto. Tiene un tope diario para que no puedan llenar la base.
-- items.popup             el contenido y la configuración del popup (texto, foto, cuándo aparece). Es público como el resto del
--                         contenido y arranca APAGADO: el cliente lo enciende cuando lo tenga listo.

create table if not exists public.newsletter_subscribers (
  id          uuid primary key default gen_random_uuid(),
  email       text not null check (length(email) <= 254 and email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source      text check (length(source) <= 40),
  created_at  timestamptz not null default now()
);
create unique index if not exists newsletter_subscribers_email on public.newsletter_subscribers (email);
create index if not exists newsletter_subscribers_time on public.newsletter_subscribers (created_at desc);

alter table public.newsletter_subscribers enable row level security;
drop policy if exists "equipo lee suscriptores" on public.newsletter_subscribers;
create policy "equipo lee suscriptores" on public.newsletter_subscribers for select to authenticated using (public.is_editor());
drop policy if exists "equipo borra suscriptores" on public.newsletter_subscribers;
create policy "equipo borra suscriptores" on public.newsletter_subscribers for delete to authenticated using (public.is_editor());
revoke all on table public.newsletter_subscribers from anon;
revoke insert, update, truncate on table public.newsletter_subscribers from authenticated;

create or replace function public.newsletter_subscribe(p_email text, p_source text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
begin
  if length(e) > 254 or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'email');
  end if;
  -- Tope diario: si alguien intenta llenar la base, deja de guardar (sin avisar) hasta el día siguiente
  if (select count(*) from public.newsletter_subscribers where created_at > now() - interval '1 day') >= 2000 then
    return jsonb_build_object('ok', true);
  end if;
  insert into public.newsletter_subscribers (email, source)
  values (e, nullif(left(coalesce(p_source, ''), 40), ''))
  on conflict (email) do nothing;
  return jsonb_build_object('ok', true);
end
$$;
revoke all on function public.newsletter_subscribe(text, text) from public;
grant execute on function public.newsletter_subscribe(text, text) to anon, authenticated;

alter table public.items drop constraint if exists items_section_check;
alter table public.items add constraint items_section_check
  check (section in ('productos','mayorista','pasos_negocios','eventos','promos','comunidad','sitio','textos','contacto','aviso','faq','popup'));

insert into public.items (section, position, active, data)
select 'popup', 0, false, $j${"slot": "popup", "nombre": "Popup de newsletter", "titulo": "Sumate a la comunidad UP SKY", "bajada": "Enterate primero de las novedades, los eventos y las promos.", "boton": "Quiero suscribirme", "consentimiento": "Al suscribirte aceptás recibir emails de UP SKY con novedades y promociones. Podés pedir que te demos de baja cuando quieras escribiéndonos. Más información en los [Términos y condiciones](terminos.html).", "exito": "¡Listo! Ya estás suscripto.", "aparece": "ambos", "segundos": 8, "repetir_dias": 14, "imagen_1": "assets/story-sabor-bottle.jpg"}$j$::jsonb
where not exists (select 1 from public.items where section = 'popup');

-- Lo cargado acá es el punto de partida, no un cambio del cliente: no debe aparecer en el Historial.
delete from public.item_history where section = 'popup' and action = 'insert';
