-- 024 · Cupones de descuento (Marketing → Promociones → Cupones)
-- Los cupones son PRIVADOS: la web no puede leer la lista (si no, cualquiera vería todos los códigos). Solo puede preguntar por UN código
-- con coupon_check() y avisar que se usó con coupon_redeem(). El panel (administrador y editor) los crea, edita, pausa y borra.
--   percent  descuento en % sobre el total de la compra (1 a 90)
--   fixed    monto fijo en pesos (nunca más que el total)
-- Condiciones opcionales: compra mínima, desde/hasta, máximo de usos. "Se usó" = alguien mandó el pedido por WhatsApp con el cupón puesto.
-- coupon_check() frena a quien pruebe códigos al azar: si hay más de 200 intentos fallidos en 10 minutos, responde "busy" para todos un rato.

create table if not exists public.coupons (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{2,23}$'),
  note       text check (length(note) <= 80),
  kind       text not null check (kind in ('percent', 'fixed')),
  value      numeric not null check (value > 0),
  min_total  numeric not null default 0 check (min_total >= 0),
  starts_at  timestamptz,
  ends_at    timestamptz,
  max_uses   integer check (max_uses is null or max_uses > 0),
  uses       integer not null default 0,
  active     boolean not null default true,
  created_by text check (created_by = lower(created_by)),
  created_at timestamptz not null default now(),
  constraint coupons_value_ok check ((kind = 'percent' and value between 1 and 90) or (kind = 'fixed' and value <= 10000000)),
  constraint coupons_dates_ok check (starts_at is null or ends_at is null or ends_at > starts_at)
);
create table if not exists public.coupon_uses (
  id        bigint generated always as identity primary key,
  coupon_id uuid not null references public.coupons (id) on delete cascade,
  at        timestamptz not null default now(),
  subtotal  numeric not null,
  discount  numeric not null
);
create index if not exists coupon_uses_coupon on public.coupon_uses (coupon_id, at desc);
create table if not exists public.coupon_fails (at timestamptz not null default now());
create index if not exists coupon_fails_at on public.coupon_fails (at);

alter table public.coupons enable row level security;
alter table public.coupon_uses enable row level security;
alter table public.coupon_fails enable row level security;
revoke all on table public.coupons, public.coupon_uses, public.coupon_fails from anon, authenticated;
grant select, insert, update, delete on table public.coupons to authenticated;
grant select on table public.coupon_uses to authenticated;
drop policy if exists "equipo ve cupones" on public.coupons;
create policy "equipo ve cupones" on public.coupons for select to authenticated using (public.is_editor());
drop policy if exists "equipo crea cupones" on public.coupons;
create policy "equipo crea cupones" on public.coupons for insert to authenticated
  with check (public.is_editor() and created_by = lower(coalesce(auth.jwt() ->> 'email', '')) and uses = 0);
drop policy if exists "equipo cambia cupones" on public.coupons;
create policy "equipo cambia cupones" on public.coupons for update to authenticated using (public.is_editor()) with check (public.is_editor());
drop policy if exists "equipo borra cupones" on public.coupons;
create policy "equipo borra cupones" on public.coupons for delete to authenticated using (public.is_editor());
drop policy if exists "equipo ve usos de cupones" on public.coupon_uses;
create policy "equipo ve usos de cupones" on public.coupon_uses for select to authenticated using (public.is_editor());
-- los usos solo los suma la base (coupon_redeem): el equipo no puede tocar el contador a mano
revoke update on table public.coupons from authenticated;
grant update (code, note, kind, value, min_total, starts_at, ends_at, max_uses, active) on table public.coupons to authenticated;

create or replace function public.coupon_check(p_code text, p_total numeric default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.coupons; k text := upper(btrim(coalesce(p_code, ''))); tot numeric := greatest(coalesce(p_total, 0), 0); d numeric;
begin
  if length(k) < 3 or length(k) > 24 then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if (select count(*) from public.coupon_fails where at > now() - interval '10 minutes') > 200 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  select * into c from public.coupons where code = k;
  if not found or not c.active then
    insert into public.coupon_fails default values;
    delete from public.coupon_fails where at < now() - interval '1 hour';
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if c.starts_at is not null and c.starts_at > now() then return jsonb_build_object('ok', false, 'reason', 'not_started'); end if;
  if c.ends_at is not null and c.ends_at < now() then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if c.max_uses is not null and c.uses >= c.max_uses then return jsonb_build_object('ok', false, 'reason', 'used_up'); end if;
  if tot < c.min_total then return jsonb_build_object('ok', false, 'reason', 'min', 'min_total', c.min_total); end if;
  d := case c.kind when 'percent' then round(tot * c.value / 100) else least(c.value, tot) end;
  return jsonb_build_object('ok', true, 'code', c.code, 'kind', c.kind, 'value', c.value, 'min_total', c.min_total, 'discount', d);
end $$;
revoke all on function public.coupon_check(text, numeric) from public;
grant execute on function public.coupon_check(text, numeric) to anon, authenticated;

-- Suma un uso (atómico: dos pedidos a la vez no pasan el máximo). La web la llama cuando se manda el pedido.
create or replace function public.coupon_redeem(p_code text, p_total numeric default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.coupons; k text := upper(btrim(coalesce(p_code, ''))); tot numeric := greatest(coalesce(p_total, 0), 0); d numeric;
begin
  if length(k) < 3 or length(k) > 24 or tot <= 0 then return jsonb_build_object('ok', false); end if;
  update public.coupons set uses = uses + 1
   where code = k and active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
     and (max_uses is null or uses < max_uses) and tot >= min_total
   returning * into c;
  if not found then return jsonb_build_object('ok', false); end if;
  d := case c.kind when 'percent' then round(tot * c.value / 100) else least(c.value, tot) end;
  insert into public.coupon_uses (coupon_id, subtotal, discount) values (c.id, tot, d);
  return jsonb_build_object('ok', true, 'discount', d);
end $$;
revoke all on function public.coupon_redeem(text, numeric) from public;
grant execute on function public.coupon_redeem(text, numeric) to anon, authenticated;
